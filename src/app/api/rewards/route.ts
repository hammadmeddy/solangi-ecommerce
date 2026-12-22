import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { coinSettings, ensureReferralCode, rankStart, toClientCoinTxn } from "@/lib/coins";
import { toClientCoinWithdrawal } from "@/lib/coin-withdrawals";

/**
 * My SBI Coins: balances (available, lifetime, redeemed), rank progress,
 * rewards, cash-outs, coins per order and the full transaction statement.
 */
export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const userId = session.sub;
  const referralCode = await ensureReferralCode(userId);
  const [user, levels, txns, byKind, grants, withdrawals, orders, referred, referredRewarded, settings] =
    await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { coinBalance: true, coinsEarnedTotal: true, rankLevel: true, rankStartCoins: true, createdAt: true },
      }),
      prisma.rankLevel.findMany({ orderBy: { level: "asc" } }),
      prisma.coinTransaction.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 500 }),
      prisma.coinTransaction.groupBy({ by: ["kind"], where: { userId }, _sum: { amount: true } }),
      prisma.rewardGrant.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
      prisma.coinWithdrawal.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 }),
      prisma.order.findMany({
        where: { userId, OR: [{ coinsAwarded: { gt: 0 } }, { coinsRedeemed: { gt: 0 } }] },
        select: {
          publicId: true,
          createdAt: true,
          status: true,
          coinsAwarded: true,
          coinsRedeemed: true,
          coinDiscountPkr: true,
          totalPkr: true,
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.user.count({ where: { referredById: userId } }),
      prisma.user.count({ where: { referredById: userId, referralRewarded: true } }),
      coinSettings(),
    ]);

  const sum = (kind: string) => byKind.find((k) => k.kind === kind)?._sum.amount ?? 0;
  // Coins spent on orders, less coins given back on cancels/refunds.
  const redeemedShopping = Math.max(0, -sum("redeemed") - sum("redeem_refund"));
  // Coins cashed out (or held for a pending cash-out), less rejected ones.
  const cashedOut = Math.max(0, -sum("withdrawal") - sum("withdrawal_reversal"));
  const ranks = levels.filter((r) => r.active || r.level === user.rankLevel);
  // Below zero after a refund: those coins have to be earned again first.
  const rankCoins = user.coinsEarnedTotal - rankStart(user, levels);
  const next = levels.find((r) => r.active && r.level > user.rankLevel) ?? null;
  const value = settings.coinValuePaisa / 100;

  return jsonOk({
    coinBalance: user.coinBalance,
    coinsEarnedTotal: user.coinsEarnedTotal,
    redeemedShopping,
    cashedOut,
    redeemedTotal: redeemedShopping + cashedOut,
    balanceValuePkr: Math.floor((Math.max(0, user.coinBalance) * settings.coinValuePaisa) / 100),
    rankLevel: user.rankLevel,
    ranks: ranks.map((r) => ({
      level: r.level,
      name: r.name,
      nameUr: r.nameUr,
      coinsRequired: r.coinsRequired,
      rewardPkr: r.rewardPkr,
      giftReward: r.giftReward,
      perks: r.perks,
    })),
    memberSince: user.createdAt.toISOString(),
    /** Coins earned since the current rank; starts again from zero at each rank */
    rankCoins: Math.max(0, rankCoins),
    nextRank: next ? { level: next.level, coinsRequired: next.coinsRequired, remaining: Math.max(0, next.coinsRequired - rankCoins) } : null,
    settings: {
      coinSharePct: settings.coinSharePct,
      coinValuePkr: value,
      coinMaxRedeemPct: settings.coinMaxRedeemPct,
      referrerCoins: settings.referrerCoins,
      refereeCoins: settings.refereeCoins,
      minCoinWithdrawal: settings.minCoinWithdrawal,
    },
    referral: { code: referralCode, joined: referred, rewarded: referredRewarded },
    transactions: txns.map(toClientCoinTxn),
    orders: orders.map((o) => ({
      id: o.publicId,
      placedAt: o.createdAt.toISOString().slice(0, 10),
      status: o.status,
      totalPkr: o.totalPkr,
      coinsEarned: o.coinsAwarded,
      coinsRedeemed: o.coinsRedeemed,
      coinDiscountPkr: o.coinDiscountPkr,
    })),
    withdrawals: withdrawals.map((w) => toClientCoinWithdrawal(w, { full: true })),
    rewards: grants.map((g) => ({
      id: g.id,
      level: g.level,
      rankName: g.rankName,
      amountPkr: g.amountPkr,
      gift: g.gift,
      status: g.status,
      adminNote: g.adminNote,
      createdAt: g.createdAt.toISOString(),
      decidedAt: g.decidedAt?.toISOString() ?? null,
    })),
  });
}
