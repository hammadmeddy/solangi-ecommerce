import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { updateRanks } from "@/lib/seller-ranks";

export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  const { levels, rows } = await updateRanks([sellerId]);
  const grants = await prisma.sellerRankGrant.findMany({ where: { sellerId }, orderBy: { level: "asc" } });
  const me = rows[0];
  return jsonOk({
    rank: me.sellerRank,
    frozen: me.rankFrozen,
    salesPkr: me.salesPkr,
    waitingPkr: me.waitingPkr,
    byModel: me.byModel,
    levels: levels.filter((l) => l.active || grants.some((g) => g.level === l.level)),
    grants: grants.map((g) => ({
      level: g.level,
      status: g.status,
      giftStatus: g.giftStatus,
      note: g.note,
      amountPkr: g.amountPkr,
      gift: g.gift,
      reachedAt: g.createdAt.toISOString(),
      decidedAt: g.decidedAt?.toISOString() ?? null,
    })),
  });
}
