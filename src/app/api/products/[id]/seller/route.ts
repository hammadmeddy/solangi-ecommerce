import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { isAway } from "@/lib/seller-settings";
import { saleActive } from "@/lib/pricing";

/** What the product page shows about the seller (only what they chose to share) and a running sale's end. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const product = await prisma.product.findFirst({
    where: { id: (await ctx.params).id, status: { in: ["active", "out"] } },
    include: { seller: { select: { store: true } } },
  });
  const store = product?.seller?.store;
  if (!product || !store) return jsonOk({ seller: null, saleEndsAt: null });
  const rank = store.sellerRank ? await prisma.sellerRankLevel.findUnique({ where: { level: store.sellerRank } }) : null;
  return jsonOk({
    seller: {
      verified: store.verified,
      city: store.showCity ? store.city : null,
      phone: store.showPhone ? store.phone : null,
      rank: rank?.name ?? null,
      away: isAway(store) ? { note: store.vacationNote, until: store.vacationUntil?.toISOString() ?? null } : null,
    },
    saleEndsAt: saleActive(product) ? (product.saleEndsAt?.toISOString() ?? null) : null,
  });
}
