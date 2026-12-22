import type { CoinTransaction, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

/**
 * SBI Coins. A buyer earns coins worth a share (default 20%) of the
 * commission Solangi makes on their delivered order. Coins earned since the last
 * IMDAD FIVE rank decide the next one: the count starts again from zero at each
 * rank, and each rank's reward is given once. Coins to spend are never touched by this.
 * Coins can also be spent at checkout.
 *
 * Like the wallet, the balance only changes here, together with a ledger row.
 */

export class CoinError extends Error {}

export type CoinKind =
  | "earned"
  | "reversed"
  | "redeemed"
  | "redeem_refund"
  | "referral"
  | "admin_credit"
  | "admin_debit"
  | "withdrawal"
  | "withdrawal_reversal";

/** Kinds that count toward (or are taken off) coins earned, and so the rank. */
const LIFETIME: Partial<Record<CoinKind, 1 | -1>> = {
  earned: 1,
  referral: 1,
  admin_credit: 1,
  reversed: -1,
  admin_debit: -1,
};

export async function postCoins(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    amount: number;
    kind: CoinKind;
    note?: string;
    refType?: "order" | "referral";
    refId?: string;
    createdById?: string;
    /** Taking back coins for a refunded order may leave the balance below zero */
    allowNegative?: boolean;
  },
) {
  const amount = Math.trunc(input.amount);
  if (!amount) throw new CoinError("Amount must not be zero");
  const lifetime = LIFETIME[input.kind];
  const res = await tx.user.updateMany({
    where: {
      id: input.userId,
      ...(amount < 0 && !input.allowNegative ? { coinBalance: { gte: -amount } } : {}),
    },
    data: {
      coinBalance: { increment: amount },
      ...(lifetime ? { coinsEarnedTotal: { increment: Math.abs(amount) * lifetime } } : {}),
    },
  });
  if (res.count !== 1) throw new CoinError("Not enough SBI Coins");
  const user = await tx.user.findUniqueOrThrow({
    where: { id: input.userId },
    select: { coinBalance: true },
  });
  return tx.coinTransaction.create({
    data: {
      userId: input.userId,
      amount,
      balanceAfter: user.coinBalance,
      kind: input.kind,
      note: (input.note ?? "").slice(0, 240),
      refType: input.refType ?? null,
      refId: input.refId ?? null,
      createdById: input.createdById ?? null,
    },
  });
}

export async function coinSettings(tx: Prisma.TransactionClient = prisma) {
  const s = await tx.siteSetting.findUnique({
    where: { id: "solo" },
    select: {
      coinSharePct: true,
      coinValuePaisa: true,
      coinMaxRedeemPct: true,
      referrerCoins: true,
      refereeCoins: true,
      minCoinWithdrawal: true,
    },
  });
  return {
    coinSharePct: s?.coinSharePct ?? 20,
    coinValuePaisa: Math.max(1, s?.coinValuePaisa ?? 50),
    coinMaxRedeemPct: s?.coinMaxRedeemPct ?? 50,
    referrerCoins: s?.referrerCoins ?? 100,
    refereeCoins: s?.refereeCoins ?? 50,
    minCoinWithdrawal: s?.minCoinWithdrawal ?? 1000,
  };
}

/** Coins worth `sharePct`% of the commission, at `coinValuePaisa` per coin (50 = Rs 0.50). */
export function coinsFor(commissionPkr: number, sharePct: number, coinValuePaisa: number) {
  // commission × pct/100 is the PKR share; ×100 for paisa; ÷ paisa per coin.
  return Math.max(0, Math.floor((commissionPkr * sharePct) / Math.max(1, coinValuePaisa)));
}

type CoinLine = { sellerId: string | null; productId: string | null; commissionPkr: number; pricePkr: number; qty: number; itemStatus?: string; sellerOffPkr?: number };

/**
 * The PKR amount coins are a share of. Seller lines use the commission Solangi took.
 * Solangi's own products carry no commission, so they use the margin Solangi would have
 * charged a seller in that category (category rate, else the site default). Without this,
 * most of the catalogue (Solangi's own stock) earned no coins at all.
 */
export async function coinBasePkr(all: CoinLine[], tx: Prisma.TransactionClient = prisma) {
  const lines = all.filter((l) => l.itemStatus !== "cancelled");
  let base = 0;
  const own = lines.filter((l) => !l.sellerId);
  for (const l of lines) if (l.sellerId) base += l.commissionPkr;
  if (own.length) {
    const ids = own.map((l) => l.productId).filter((x): x is string => Boolean(x));
    const products = ids.length
      ? await tx.product.findMany({ where: { id: { in: ids } }, select: { id: true, categoryId: true } })
      : [];
    const catIds = [...new Set(products.map((p) => p.categoryId).filter((x): x is string => Boolean(x)))];
    const cats = catIds.length
      ? await tx.category.findMany({ where: { id: { in: catIds } }, select: { id: true, commissionPct: true } })
      : [];
    const site = await tx.siteSetting.findUnique({ where: { id: "solo" }, select: { defaultCommissionPct: true } });
    const fallback = site?.defaultCommissionPct ?? 10;
    const catOf = new Map(products.map((p) => [p.id, p.categoryId]));
    const pctOf = new Map(cats.map((c) => [c.id, c.commissionPct]));
    for (const l of own) {
      const cat = l.productId ? catOf.get(l.productId) : undefined;
      const pct = (cat ? pctOf.get(cat) : null) ?? fallback;
      base += Math.round((l.pricePkr * l.qty * pct) / 100);
    }
  }
  return base;
}

/** Coins this order gives (or will give) once delivered. */
export async function coinsForOrder(lines: CoinLine[], tx: Prisma.TransactionClient = prisma) {
  const s = await coinSettings(tx);
  return coinsFor(await coinBasePkr(lines, tx), s.coinSharePct, s.coinValuePaisa);
}

/** How many coins this order may use, and the PKR discount they give. */
/**
 * How many coins this order may use, and the whole-rupee discount they give.
 * Only as many coins as make whole rupees are taken (at Rs 0.50, an odd coin stays).
 */
export function redeemable(balance: number, totalPkr: number, s: { coinValuePaisa: number; coinMaxRedeemPct: number }) {
  const paisa = Math.max(1, s.coinValuePaisa);
  const maxPkr = Math.floor((totalPkr * s.coinMaxRedeemPct) / 100);
  const maxCoins = Math.max(0, Math.min(balance, Math.floor((maxPkr * 100) / paisa)));
  const discountPkr = Math.floor((maxCoins * paisa) / 100);
  const coins = Math.ceil((discountPkr * 100) / paisa);
  return { coins: discountPkr > 0 ? coins : 0, discountPkr };
}

/** Whole-rupee value of a number of coins, and how many coins that uses. */
export function coinsToPkr(coins: number, coinValuePaisa: number) {
  const paisa = Math.max(1, coinValuePaisa);
  const valuePkr = Math.floor((Math.max(0, coins) * paisa) / 100);
  return { valuePkr, coins: valuePkr > 0 ? Math.ceil((valuePkr * 100) / paisa) : 0 };
}

export type RankUp = { userId: string; level: number; name: string; rewardPkr: number; gift: string };

type RankUser = { coinsEarnedTotal: number; rankLevel: number; rankStartCoins: number | null };

/**
 * Coins earned in total when counting for the next rank began. Customers who reached their
 * rank before the count restarted at each rank did so at that level's old all-time target.
 */
export function rankStart(user: RankUser, levels: { level: number; coinsRequired: number }[]) {
  return user.rankStartCoins ?? levels.find((l) => l.level === user.rankLevel)?.coinsRequired ?? 0;
}

/** Fixes the starting point of customers from before the restart, before targets are edited. */
export async function fixRankStarts(tx: Prisma.TransactionClient) {
  for (const l of await tx.rankLevel.findMany({ select: { level: true, coinsRequired: true } })) {
    await tx.user.updateMany({ where: { rankLevel: l.level, rankStartCoins: null }, data: { rankStartCoins: l.coinsRequired } });
  }
}

/**
 * Upgrades the rank automatically for every level newly reached, and records
 * its reward (cash and/or gift) as pending for the admin to approve.
 * Each level is granted once per customer. Coins above a target count toward the next one.
 */
export async function checkRankUp(tx: Prisma.TransactionClient, userId: string): Promise<RankUp[]> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { coinsEarnedTotal: true, rankLevel: true, rankStartCoins: true },
  });
  if (!user) return [];
  const levels = await tx.rankLevel.findMany({ orderBy: { level: "asc" } });
  let start = rankStart(user, levels);
  const reached: typeof levels = [];
  for (const l of levels) {
    if (!l.active || l.level <= user.rankLevel) continue;
    if (user.coinsEarnedTotal - start < l.coinsRequired) break;
    start += l.coinsRequired;
    reached.push(l);
  }
  if (!reached.length) return [];
  // Conditional, so two orders delivered at the same moment can't both move the rank.
  const moved = await tx.user.updateMany({
    where: { id: userId, rankLevel: user.rankLevel },
    data: { rankLevel: reached[reached.length - 1].level, rankStartCoins: start },
  });
  if (!moved.count) return [];
  const ups: RankUp[] = [];
  for (const r of reached) {
    const already = await tx.rewardGrant.findUnique({ where: { userId_level: { userId, level: r.level } } });
    if (already) continue;
    const hasReward = r.rewardPkr > 0 || r.giftReward.trim() !== "";
    await tx.rewardGrant.create({
      data: {
        userId,
        level: r.level,
        rankName: r.name,
        amountPkr: r.rewardPkr,
        gift: r.giftReward,
        status: hasReward ? "pending" : "completed",
      },
    });
    ups.push({ userId, level: r.level, name: r.name, rewardPkr: r.rewardPkr, gift: r.giftReward });
  }
  return ups;
}

export type CoinEvents = {
  earned?: { userId: string; order: string; coins: number };
  referral?: { referrerId: string; refereeId: string; referrerCoins: number; refereeCoins: number };
  rankUps: RankUp[];
};

/**
 * Called once an order is delivered: gives the buyer their coins, pays the
 * referral bonus if this is their first delivered order, and pays any rank
 * reward. Safe to call twice; the order only ever pays out once.
 */
export async function awardOrderCoins(orderId: string): Promise<CoinEvents> {
  return prisma.$transaction(async (tx) => {
    const events: CoinEvents = { rankUps: [] };
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order || order.status !== "delivered" || !order.userId || order.coinsAwarded > 0) return events;
    // Returned or refunded orders don't count toward coins or rank.
    const returned = await tx.returnRequest.count({
      where: { orderId: order.id, status: { in: ["approved", "refunded"] } },
    });
    if (returned) return events;
    const buyer = await tx.user.findUnique({
      where: { id: order.userId },
      select: { id: true, status: true, referredById: true, referralRewarded: true },
    });
    if (!buyer || buyer.status === "deleted") return events;

    const s = await coinSettings(tx);
    const coins = coinsFor(await coinBasePkr(order.items, tx), s.coinSharePct, s.coinValuePaisa);
    if (coins > 0) {
      // Conditional so two "delivered" clicks can't both pay.
      const claimed = await tx.order.updateMany({
        where: { id: order.id, coinsAwarded: 0 },
        data: { coinsAwarded: coins },
      });
      if (claimed.count === 1) {
        await postCoins(tx, {
          userId: buyer.id,
          amount: coins,
          kind: "earned",
          refType: "order",
          refId: order.publicId,
        });
        events.earned = { userId: buyer.id, order: order.publicId, coins };
      }
    }

    // Referral: on the new customer's first delivered order.
    if (buyer.referredById && !buyer.referralRewarded) {
      const marked = await tx.user.updateMany({
        where: { id: buyer.id, referralRewarded: false },
        data: { referralRewarded: true },
      });
      const referrer = await tx.user.findUnique({
        where: { id: buyer.referredById },
        select: { id: true, status: true },
      });
      if (marked.count === 1 && referrer && referrer.status === "active") {
        if (s.referrerCoins > 0) {
          await postCoins(tx, {
            userId: referrer.id,
            amount: s.referrerCoins,
            kind: "referral",
            refType: "referral",
            refId: buyer.id,
            note: "Friend's first order delivered",
          });
        }
        if (s.refereeCoins > 0) {
          await postCoins(tx, {
            userId: buyer.id,
            amount: s.refereeCoins,
            kind: "referral",
            refType: "referral",
            refId: referrer.id,
            note: "Welcome bonus for joining with a referral",
          });
        }
        events.referral = {
          referrerId: referrer.id,
          refereeId: buyer.id,
          referrerCoins: s.referrerCoins,
          refereeCoins: s.refereeCoins,
        };
        events.rankUps.push(...(await checkRankUp(tx, referrer.id)));
      }
    }

    events.rankUps.push(...(await checkRankUp(tx, buyer.id)));
    return events;
  });
}

/**
 * Takes back the coins an order earned (refund or a late cancel). The
 * balance may go below zero if they were already spent; ranks already reached
 * are kept.
 */
export async function reverseOrderCoins(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { id: true, publicId: true, userId: true, coinsAwarded: true },
  });
  if (!order?.userId || order.coinsAwarded <= 0) return 0;
  const cleared = await tx.order.updateMany({
    where: { id: order.id, coinsAwarded: order.coinsAwarded },
    data: { coinsAwarded: 0 },
  });
  if (cleared.count !== 1) return 0;
  await postCoins(tx, {
    userId: order.userId,
    amount: -order.coinsAwarded,
    kind: "reversed",
    refType: "order",
    refId: order.publicId,
    allowNegative: true,
  });
  return order.coinsAwarded;
}

export function toClientCoinTxn(t: CoinTransaction) {
  return {
    id: t.id,
    amount: t.amount,
    balanceAfter: t.balanceAfter,
    kind: t.kind,
    note: t.note,
    refType: t.refType,
    refId: t.refId,
    createdAt: t.createdAt.toISOString(),
  };
}

export type ClientCoinTxn = ReturnType<typeof toClientCoinTxn>;

/** Short shareable code, e.g. "SB7K2Q". */
export async function ensureReferralCode(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true } });
  if (user?.referralCode) return user.referralCode;
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = "SB" + Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
    const res = await prisma.user
      .updateMany({ where: { id: userId, referralCode: null }, data: { referralCode: code } })
      .catch(() => ({ count: 0 }));
    if (res.count === 1) return code;
    const now = await prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true } });
    if (now?.referralCode) return now.referralCode;
  }
  throw new Error("Could not create a referral code");
}
