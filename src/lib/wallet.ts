import type { Prisma, WalletTransaction, WithdrawalRequest } from "@prisma/client";

/**
 * Customer wallet. The balance lives on User.walletBalancePkr and only ever
 * changes here, in the same database transaction as the WalletTransaction row
 * that explains it. Debits are conditional, so the balance can't go negative
 * even when two requests race.
 */

export class WalletError extends Error {}

export type WalletKind =
  | "refund"
  | "order_payment"
  | "order_refund"
  | "withdrawal"
  | "withdrawal_reversal"
  | "admin_credit"
  | "admin_debit"
  | "rank_reward";

export async function postWallet(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    /** Positive adds money, negative takes it out */
    amountPkr: number;
    kind: WalletKind;
    note?: string;
    refType?: "order" | "return" | "withdrawal";
    refId?: string;
    createdById?: string;
  },
) {
  const amount = Math.trunc(input.amountPkr);
  if (!amount) throw new WalletError("Amount must not be zero");

  const res = await tx.user.updateMany({
    where: { id: input.userId, ...(amount < 0 ? { walletBalancePkr: { gte: -amount } } : {}) },
    data: { walletBalancePkr: { increment: amount } },
  });
  if (res.count !== 1) throw new WalletError("Not enough balance in the wallet");

  const user = await tx.user.findUniqueOrThrow({
    where: { id: input.userId },
    select: { walletBalancePkr: true },
  });
  return tx.walletTransaction.create({
    data: {
      userId: input.userId,
      amountPkr: amount,
      balanceAfter: user.walletBalancePkr,
      kind: input.kind,
      note: (input.note ?? "").slice(0, 240),
      refType: input.refType ?? null,
      refId: input.refId ?? null,
      createdById: input.createdById ?? null,
    },
  });
}

export function toClientWalletTxn(t: WalletTransaction) {
  return {
    id: t.id,
    amountPkr: t.amountPkr,
    balanceAfter: t.balanceAfter,
    kind: t.kind,
    note: t.note,
    refType: t.refType,
    refId: t.refId,
    createdAt: t.createdAt.toISOString(),
  };
}

export const WITHDRAWAL_METHODS = ["jazzcash", "easypaisa", "bank"] as const;

/** Shows only the last 4 digits outside the admin panel. */
export function maskAccount(n: string) {
  return n.length <= 4 ? n : `${"•".repeat(Math.min(8, n.length - 4))}${n.slice(-4)}`;
}

export function toClientWithdrawal(
  w: WithdrawalRequest & { user?: { name: string; phone: string; email: string | null } },
  opts: { full?: boolean } = {},
) {
  return {
    id: w.publicId,
    amountPkr: w.amountPkr,
    method: w.method,
    accountTitle: w.accountTitle,
    accountNumber: opts.full ? w.accountNumber : maskAccount(w.accountNumber),
    bankName: w.bankName,
    status: w.status,
    adminNote: w.adminNote,
    paidRef: w.paidRef,
    processedAt: w.processedAt?.toISOString() ?? null,
    createdAt: w.createdAt.toISOString(),
    customer: w.user ? { name: w.user.name, phone: w.user.phone, email: w.user.email } : null,
  };
}

export type ClientWalletTxn = ReturnType<typeof toClientWalletTxn>;
export type ClientWithdrawal = ReturnType<typeof toClientWithdrawal>;
