import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { sellerSales } from "@/lib/earnings";
import { logSeller } from "@/lib/seller-business";
import { notify } from "@/lib/notify";

/** The client's rank table. Saved once; after that the admin's own values are used. */
const LEVELS: Prisma.SellerRankLevelCreateManyInput[] = [
  { level: 1, name: "STARTER SELLER", targetPkr: 50_000, rewardPkr: 0, gift: "Digital Achievement Certificate", benefits: "Basic Seller Support" },
  { level: 2, name: "ACTIVE SELLER", targetPkr: 200_000, rewardPkr: 1_000, gift: "Achievement Certificate + Shopping Voucher", benefits: "Priority Seller Support" },
  { level: 3, name: "PROFESSIONAL SELLER", targetPkr: 500_000, rewardPkr: 3_000, gift: "Professional Trophy + Certificate", benefits: "Marketing & Promotional Support" },
  { level: 4, name: "EXPERT SELLER", targetPkr: 1_000_000, rewardPkr: 10_000, gift: "Smartphone OR Professional Business Kit", benefits: "Featured Seller Placement + Priority Support" },
  { level: 5, name: "MASTER SELLER", targetPkr: 2_500_000, rewardPkr: 25_000, gift: "Laptop OR Premium Business Gift", benefits: "Premium Seller Promotion + Dedicated Account Manager" },
];

export async function rankLevels() {
  const rows = await prisma.sellerRankLevel.findMany({ orderBy: { level: "asc" } });
  if (rows.length) return rows;
  for (const l of LEVELS) await prisma.sellerRankLevel.upsert({ where: { level: l.level }, update: {}, create: l });
  return prisma.sellerRankLevel.findMany({ orderBy: { level: "asc" } });
}

/** Sales that count: delivered, past the return time, less refunds, plus any correction by Solangi. */
export async function rankSales(sellerIds?: string[]) {
  const [sales, stores] = await Promise.all([
    sellerSales(sellerIds),
    prisma.sellerStore.findMany({
      where: { status: { in: ["approved", "suspended"] }, ...(sellerIds ? { userId: { in: sellerIds } } : {}) },
      select: { userId: true, name: true, status: true, sellerRank: true, rankFrozen: true, rankAdjustPkr: true },
    }),
  ]);
  return stores.map((s) => {
    const mine = sales.filter((x) => x.sellerId === s.userId);
    const cleared = mine.filter((x) => x.state === "cleared");
    const byModel: Record<string, number> = {};
    for (const x of cleared) byModel[x.model ?? ""] = (byModel[x.model ?? ""] ?? 0) + x.keptPkr;
    return {
      ...s,
      byModel,
      waitingPkr: mine.filter((x) => x.state === "held").reduce((n, x) => n + x.keptPkr, 0),
      salesPkr: Math.max(0, cleared.reduce((n, x) => n + x.keptPkr, 0) + s.rankAdjustPkr),
    };
  });
}

/**
 * Records every rank newly reached and puts its reward in the admin's queue, once per seller and
 * rank. Runs when a seller or the admin opens the rank page (sales count days after delivery, so
 * no single order event is the right moment).
 */
export async function updateRanks(sellerIds?: string[]) {
  const [levels, rows] = await Promise.all([rankLevels(), rankSales(sellerIds)]);
  for (const s of rows) {
    if (s.rankFrozen || s.status !== "approved") continue;
    const reached = levels.filter((l) => l.active && l.level > s.sellerRank && l.targetPkr <= s.salesPkr);
    for (const l of reached) {
      try {
        await prisma.$transaction(async (tx) => {
          await tx.sellerRankGrant.create({
            data: { sellerId: s.userId, level: l.level, rankName: l.name, salesPkr: s.salesPkr, amountPkr: l.rewardPkr, gift: l.gift },
          });
          await tx.sellerStore.updateMany({ where: { userId: s.userId, sellerRank: { lt: l.level } }, data: { sellerRank: l.level } });
          await logSeller(tx, { userId: s.userId, scope: "rank", refKey: String(l.level), action: "reached", note: l.name });
        });
      } catch (err) {
        // Already recorded (another tab, or a rank reached before a correction lowered it).
        if ((err as { code?: string }).code !== "P2002") throw err;
        await prisma.sellerStore.updateMany({ where: { userId: s.userId, sellerRank: { lt: l.level } }, data: { sellerRank: l.level } });
        continue;
      }
      await notify(s.userId, { type: "seller_update", what: "rank", name: l.name, status: "reached" });
      s.sellerRank = l.level;
    }
  }
  return { levels, rows };
}

/** Rewards may use a share (10%) of commission income after costs. */
export async function rankBudget(tx: Prisma.TransactionClient = prisma) {
  const [site, sales, given] = await Promise.all([
    tx.siteSetting.findUnique({ where: { id: "solo" }, select: { sellerCostsPkr: true, sellerRewardPct: true } }),
    sellerSales(undefined, tx),
    tx.sellerRankGrant.findMany({ where: { status: "approved" }, select: { amountPkr: true, giftCostPkr: true } }),
  ]);
  const commissionPkr = sales
    .filter((s) => s.state === "cleared")
    .reduce((n, s) => n + (s.grossPkr ? Math.round((s.commissionPkr * s.keptPkr) / s.grossPkr) : 0), 0);
  const costsPkr = site?.sellerCostsPkr ?? 0;
  const pct = site?.sellerRewardPct ?? 10;
  const totalPkr = Math.max(0, Math.floor(((commissionPkr - costsPkr) * pct) / 100));
  const usedPkr = given.reduce((n, g) => n + g.amountPkr + g.giftCostPkr, 0);
  return { commissionPkr, costsPkr, pct, totalPkr, usedPkr, leftPkr: totalPkr - usedPkr };
}
