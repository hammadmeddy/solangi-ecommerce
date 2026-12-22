import type { Prisma, Product, SellerCampaign } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseJson } from "@/lib/marketplace";
import { saleActive } from "@/lib/pricing";
import { OrderError } from "@/lib/order-map";

export const CAMPAIGN_KINDS = ["discount", "flash", "featured", "banner"] as const;
export type CampaignKind = (typeof CAMPAIGN_KINDS)[number];
/** These set the sale price on the products; the others ask for a place on the home page. */
export const isPriceCampaign = (kind: string) => kind === "discount" || kind === "flash";

export const campaignProducts = (c: Pick<SellerCampaign, "productIds">) => parseJson<string[]>(c.productIds, []);

type Tx = Prisma.TransactionClient;

/** Puts the campaign's sale price on its products. */
export async function applyCampaign(c: SellerCampaign, tx: Tx) {
  for (const p of await tx.product.findMany({ where: { id: { in: campaignProducts(c) }, sellerId: c.sellerId } })) {
    await tx.product.update({
      where: { id: p.id },
      data: {
        salePricePkr: Math.max(1, Math.round((p.pricePkr * (100 - c.percent)) / 100)),
        saleStartsAt: c.startsAt,
        saleEndsAt: c.endsAt,
      },
    });
  }
}

/** Takes the campaign's sale price off again (a sale the seller set themselves since then stays). */
export async function clearCampaign(c: SellerCampaign, tx: Tx) {
  if (!isPriceCampaign(c.kind)) return;
  await tx.product.updateMany({
    where: { id: { in: campaignProducts(c) }, sellerId: c.sellerId, saleStartsAt: c.startsAt, saleEndsAt: c.endsAt },
    data: { salePricePkr: null, saleStartsAt: null, saleEndsAt: null },
  });
}

/**
 * Counts an order line toward the campaign it was priced by. With a unit limit, the units are
 * taken in one step so two buyers can't share the last one; the sale stops when they run out.
 */
export async function claimCampaign(
  product: Product,
  price: { unitPkr: number; model: string | null },
  qty: number,
  tx: Tx,
): Promise<{ id: string; offPkr: number } | null> {
  if (!product.sellerId || price.model !== product.model || !saleActive(product) || price.unitPkr >= product.pricePkr) return null;
  const now = new Date();
  const running = await tx.sellerCampaign.findMany({
    where: {
      sellerId: product.sellerId,
      status: "approved",
      kind: { in: ["discount", "flash"] },
      startsAt: { lte: now },
      endsAt: { gt: now },
    },
  });
  const c = running.find((r) => campaignProducts(r).includes(product.id));
  if (!c) return null;
  const took = await tx.$executeRaw`UPDATE SellerCampaign SET unitsSold = unitsSold + ${qty} WHERE id = ${c.id} AND (unitLimit IS NULL OR unitsSold + ${qty} <= unitLimit)`;
  if (took !== 1) {
    const left = Math.max(0, (c.unitLimit ?? 0) - c.unitsSold);
    throw new OrderError(`${product.name}: only ${left} left at the sale price`);
  }
  if (c.unitLimit != null && c.unitsSold + qty >= c.unitLimit) {
    await tx.sellerCampaign.update({ where: { id: c.id }, data: { status: "ended", note: "Sold out" } });
    await clearCampaign(c, tx);
  }
  return { id: c.id, offPkr: (product.pricePkr - price.unitPkr) * qty };
}

/** Campaigns with what they brought in. Home-page ones count their products' orders while they ran. */
export async function campaignRows(where: Prisma.SellerCampaignWhereInput) {
  const rows = await prisma.sellerCampaign.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { seller: { select: { store: { select: { name: true } } } } },
  });
  const now = new Date();
  return Promise.all(
    rows.map(async (c) => {
      const productIds = campaignProducts(c);
      const lines =
        c.status === "pending" || c.status === "rejected"
          ? []
          : await prisma.orderItem.findMany({
              where: {
                itemStatus: { not: "cancelled" },
                ...(isPriceCampaign(c.kind)
                  ? { campaignId: c.id }
                  : { sellerId: c.sellerId, productId: { in: productIds }, order: { createdAt: { gte: c.startsAt, lt: c.endsAt } } }),
              },
              select: { orderId: true, qty: true, pricePkr: true, campaignOffPkr: true },
            });
      return {
        id: c.id,
        store: c.seller.store?.name ?? "",
        kind: c.kind as CampaignKind,
        name: c.name,
        percent: c.percent,
        productIds,
        bannerUrl: c.bannerUrl,
        startsAt: c.startsAt.toISOString(),
        endsAt: c.endsAt.toISOString(),
        unitLimit: c.unitLimit,
        status: c.status !== "approved" ? c.status : c.endsAt <= now ? "ended" : c.startsAt > now ? "scheduled" : "running",
        note: c.note,
        clicks: c.clicks,
        orders: new Set(lines.map((l) => l.orderId)).size,
        units: lines.reduce((n, l) => n + l.qty, 0),
        salesPkr: lines.reduce((n, l) => n + l.qty * l.pricePkr, 0),
        costPkr: lines.reduce((n, l) => n + l.campaignOffPkr, 0),
      };
    }),
  );
}

export type CampaignRow = Awaited<ReturnType<typeof campaignRows>>[number];
