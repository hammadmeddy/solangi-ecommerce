import type { Payout, PayoutAccount, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { OPEN_PAYOUTS, payoutRef, sellerBalances } from "@/lib/earnings";
import { PAYOUT_METHODS } from "@/lib/payout-account";
import { maskAccount } from "@/lib/wallet";
import { logSeller } from "@/lib/seller-business";
import { sellerFeatures } from "@/lib/seller-features";

export class PayoutError extends Error {}

export async function payoutRules(tx: Prisma.TransactionClient = prisma) {
  const s = await tx.siteSetting.findUnique({ where: { id: "solo" } });
  const methods = (s?.sellerPayoutMethods ?? PAYOUT_METHODS.join(",")).split(",");
  return {
    minPkr: s?.sellerMinWithdrawalPkr ?? 500,
    maxPkr: s?.sellerMaxWithdrawalPkr ?? 0,
    feePkr: s?.sellerWithdrawalFeePkr ?? 0,
    methods: PAYOUT_METHODS.filter((m) => methods.includes(m)),
    enabled: sellerFeatures(s?.sellerFeatures).withdrawals,
  };
}

/** Until the transaction ends, no other request can reserve this seller's money. */
export async function lockSeller(sellerId: string, tx: Prisma.TransactionClient) {
  await tx.$executeRaw`UPDATE SellerStore SET payoutSeq = payoutSeq + 1 WHERE userId = ${sellerId}`;
}

export async function newPayoutNumber(tx: Prisma.TransactionClient) {
  for (let i = 0; i < 6; i++) {
    const publicId = `SW-${100000 + Math.floor(Math.random() * 900000)}`;
    if (!(await tx.payout.findFirst({ where: { publicId }, select: { id: true } }))) return publicId;
  }
  throw new Error("Could not allocate a withdrawal number");
}

/** Takes the amount out of the available balance and puts it in the admin's queue. */
export async function requestPayout(sellerId: string, accountId: string, amountPkr: number) {
  return prisma.$transaction(async (tx) => {
    await lockSeller(sellerId, tx);
    const rules = await payoutRules(tx);
    if (!rules.enabled) throw new PayoutError("Withdrawals are switched off at the moment");
    const account = await tx.payoutAccount.findFirst({ where: { id: accountId, userId: sellerId } });
    if (!account) throw new PayoutError("Choose where to send the money");
    if (account.status !== "verified") throw new PayoutError("Solangi has to check this account before money can be sent to it");
    if (!(rules.methods as string[]).includes(account.method)) throw new PayoutError("This way of paying is switched off. Choose another account.");
    if (await tx.payout.findFirst({ where: { sellerId, source: "seller", status: { in: OPEN_PAYOUTS } } })) {
      throw new PayoutError("You already have a withdrawal in progress");
    }
    const min = Math.max(rules.minPkr, rules.feePkr + 1);
    if (amountPkr < min) throw new PayoutError(`The smallest withdrawal is Rs ${min.toLocaleString("en-PK")}`);
    if (rules.maxPkr && amountPkr > rules.maxPkr) throw new PayoutError(`The largest withdrawal is Rs ${rules.maxPkr.toLocaleString("en-PK")}`);
    const balance = (await sellerBalances([sellerId], tx)).get(sellerId)!;
    if (amountPkr > balance.availablePkr) throw new PayoutError("That is more than your available balance");

    const payout = await tx.payout.create({
      data: {
        publicId: await newPayoutNumber(tx),
        source: "seller",
        sellerId,
        amountPkr,
        feePkr: rules.feePkr,
        method: account.method,
        accountTitle: account.accountTitle,
        accountNumber: account.accountNumber,
        bankName: account.bankName,
      },
    });
    await logSeller(tx, { userId: sellerId, scope: "payout", refKey: payout.id, action: "pending" });
    return payout;
  });
}

export const PAYOUT_MOVES: Record<string, { from: string[]; to: string }> = {
  review: { from: ["pending"], to: "under_review" },
  approve: { from: ["pending", "under_review"], to: "approved" },
  process: { from: ["pending", "under_review", "approved"], to: "processing" },
  paid: { from: ["pending", "under_review", "approved", "processing"], to: "paid" },
  reject: { from: ["pending", "under_review", "approved"], to: "rejected" },
  fail: { from: ["processing"], to: "failed" },
  reverse: { from: ["paid"], to: "reversed" },
};

export function toClientPayout(p: Payout, opts: { full?: boolean } = {}) {
  return {
    id: p.id,
    ref: payoutRef(p),
    source: p.source,
    amountPkr: p.amountPkr,
    feePkr: p.feePkr,
    sendPkr: p.amountPkr - p.feePkr,
    periodLabel: p.periodLabel,
    status: p.status,
    note: p.note,
    reason: p.reason,
    method: p.method,
    accountTitle: p.accountTitle,
    accountNumber: opts.full ? p.accountNumber : maskAccount(p.accountNumber),
    bankName: p.bankName,
    paidRef: p.paidRef,
    paidAt: p.paidAt?.toISOString() ?? null,
    decidedAt: p.decidedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  };
}

export type ClientPayout = ReturnType<typeof toClientPayout>;

export function toClientAccount(a: PayoutAccount, opts: { full?: boolean } = {}) {
  return {
    id: a.id,
    method: a.method,
    accountTitle: a.accountTitle,
    accountNumber: opts.full ? a.accountNumber : maskAccount(a.accountNumber),
    bankName: a.bankName,
    isDefault: a.isDefault,
    status: a.status,
    note: a.note,
    createdAt: a.createdAt.toISOString(),
  };
}

export type ClientPayoutAccount = ReturnType<typeof toClientAccount>;
