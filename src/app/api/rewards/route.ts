import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { coinSettings, ensureReferralCode, toClientCoinTxn } from "@/lib/coins";

/** SBI Coins, IMDAD FIVE rank progress, rewards history and referral details. */
export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const referralCode = await ensureReferralCode(session.sub);
  const [user, ranks, txns, grants, referred, referredRewarded, settings] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: session.sub },
      select: { coinBalance: true, coinsEarnedTotal: true, rankLevel: true },
    }),
    prisma.rankLevel.findMany({ where: { active: true }, orderBy: { level: "asc" } }),
    prisma.coinTransaction.findMany({ where: { userId: session.sub }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.rewardGrant.findMany({ where: { userId: session.sub }, orderBy: { createdAt: "desc" } }),
    prisma.user.count({ where: { referredById: session.sub } }),
    prisma.user.count({ where: { referredById: session.sub, referralRewarded: true } }),
    coinSettings(),
  ]);
  const next = ranks.find((r) => r.level > user.rankLevel) ?? null;
  return jsonOk({
    coinBalance: user.coinBalance,
    coinsEarnedTotal: user.coinsEarnedTotal,
    rankLevel: user.rankLevel,
    ranks: ranks.map((r) => ({
      level: r.level,
      name: r.name,
      nameUr: r.nameUr,
      coinsRequired: r.coinsRequired,
      rewardPkr: r.rewardPkr,
      perks: r.perks,
    })),
    nextRank: next ? { level: next.level, coinsRequired: next.coinsRequired } : null,
    settings: {
      coinSharePct: settings.coinSharePct,
      coinValuePkr: settings.coinValuePaisa / 100,
      coinMaxRedeemPct: settings.coinMaxRedeemPct,
      referrerCoins: settings.referrerCoins,
      refereeCoins: settings.refereeCoins,
    },
    referral: { code: referralCode, joined: referred, rewarded: referredRewarded },
    transactions: txns.map(toClientCoinTxn),
    rewards: grants.map((g) => ({
      id: g.id,
      level: g.level,
      rankName: g.rankName,
      amountPkr: g.amountPkr,
      createdAt: g.createdAt.toISOString(),
    })),
  });
}
