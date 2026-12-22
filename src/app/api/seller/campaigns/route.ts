import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { applyCampaign, CAMPAIGN_KINDS, campaignProducts, campaignRows, isPriceCampaign } from "@/lib/campaigns";
import { sellerFeatures } from "@/lib/seller-features";
import { logSeller } from "@/lib/seller-business";
import { lockSeller } from "@/lib/seller-payouts";
import { OrderError } from "@/lib/order-map";
import { saveImageUpload } from "@/lib/uploads";
import { toClientCoupon } from "@/lib/coupon-admin";

export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  const [campaigns, coupons, site] = await Promise.all([
    campaignRows({ sellerId }),
    prisma.coupon.findMany({ where: { sellerId }, orderBy: { createdAt: "desc" } }),
    prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { sellerFeatures: true } }),
  ]);
  const used = await prisma.order.findMany({
    where: { couponCode: { in: coupons.map((c) => c.code) }, status: { not: "cancelled" } },
    select: { couponCode: true, items: { where: { sellerId, itemStatus: { not: "cancelled" } }, select: { qty: true, pricePkr: true, sellerOffPkr: true } } },
  });
  return jsonOk({
    features: sellerFeatures(site?.sellerFeatures),
    campaigns,
    coupons: coupons.map((c) => {
      const lines = used.filter((o) => o.couponCode === c.code).flatMap((o) => o.items);
      return {
        ...toClientCoupon(c),
        suspended: c.suspended,
        orders: used.filter((o) => o.couponCode === c.code).length,
        salesPkr: lines.reduce((n, l) => n + l.qty * l.pricePkr, 0),
        costPkr: lines.reduce((n, l) => n + l.sellerOffPkr, 0),
      };
    }),
  });
}

const schema = z.object({
  kind: z.enum(CAMPAIGN_KINDS),
  name: z.string().trim().min(3).max(80),
  percent: z.number().int().min(5).max(80).optional(),
  productIds: z.array(z.string()).max(100).default([]),
  /** Every live product in this category, instead of picking them */
  categoryId: z.string().optional(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  unitLimit: z.number().int().positive().max(100_000).nullable().optional(),
  bannerDataUrl: z.string().max(2_200_000).optional(),
});

const DAY = 86_400_000;

/** Discounts and flash sales start on their own; home-page places wait for the admin. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check the campaign: a name, products, dates and a discount from 5% to 80%", 400);
  const v = parsed.data;
  const site = await prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { sellerFeatures: true } });
  if (!sellerFeatures(site?.sellerFeatures).campaigns) return jsonError("Campaigns are switched off at the moment", 409);

  const startsAt = new Date(Math.max(Date.parse(v.startsAt), Date.now()));
  const endsAt = new Date(v.endsAt);
  if (endsAt <= startsAt) return jsonError("The campaign must end after it starts", 400);
  if (startsAt.getTime() > Date.now() + 90 * DAY) return jsonError("Campaigns can be planned up to 90 days ahead", 400);
  const longest = v.kind === "flash" ? 3 : 60;
  if (endsAt.getTime() - startsAt.getTime() > longest * DAY) return jsonError(`This kind of campaign can run for up to ${longest} days`, 400);
  const priced = isPriceCampaign(v.kind);
  if (priced && !v.percent) return jsonError("Enter a discount from 5% to 80%", 400);
  if (v.kind === "banner" && !v.bannerDataUrl) return jsonError("Add a banner picture", 400);

  const products = await prisma.product.findMany({
    where: { sellerId, status: { in: ["active", "out"] }, ...(v.categoryId ? { categoryId: v.categoryId } : { id: { in: v.productIds } }) },
  });
  if (!products.length || (!v.categoryId && products.length !== new Set(v.productIds).size)) {
    return jsonError("Choose products that are on sale in your shop", 400);
  }

  let bannerUrl: string | null = null;
  if (v.kind === "banner") {
    try {
      bannerUrl = await saveImageUpload("banner", sellerId, v.bannerDataUrl!);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : "Could not save the picture", 400);
    }
  }

  try {
    const id = await prisma.$transaction(async (tx) => {
      await lockSeller(sellerId, tx);
      if (priced) {
        // One sale at a time per product, so prices stay clear.
        const ids = products.map((p) => p.id);
        const others = await tx.sellerCampaign.findMany({
          where: { sellerId, status: "approved", kind: { in: ["discount", "flash"] }, endsAt: { gt: new Date() } },
        });
        const clash = others.find((c) => campaignProducts(c).some((p) => ids.includes(p)));
        if (clash) throw new OrderError(`Some of these products are already in "${clash.name}"`);
        const now = new Date();
        const own = await tx.product.findFirst({
          where: { id: { in: ids }, salePricePkr: { not: null }, OR: [{ saleEndsAt: null }, { saleEndsAt: { gt: now } }] },
        });
        if (own) throw new OrderError(`${own.name} already has a sale price. Remove it from the product first.`);
      }
      const c = await tx.sellerCampaign.create({
        data: {
          sellerId,
          kind: v.kind,
          name: v.name,
          percent: priced ? v.percent! : 0,
          productIds: JSON.stringify(products.map((p) => p.id)),
          bannerUrl,
          startsAt,
          endsAt,
          unitLimit: priced ? (v.unitLimit ?? null) : null,
          status: priced ? "approved" : "pending",
        },
      });
      if (priced) await applyCampaign(c, tx);
      await logSeller(tx, { userId: sellerId, scope: "campaign", refKey: c.id, action: "created", note: v.name });
      return c.id;
    });
    return jsonOk({ campaign: (await campaignRows({ id }))[0] }, { status: 201 });
  } catch (err) {
    if (err instanceof OrderError) return jsonError(err.message, 409);
    throw err;
  }
}
