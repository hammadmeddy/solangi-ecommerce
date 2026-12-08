import type { CoinWithdrawal } from "@prisma/client";
import { maskAccount } from "@/lib/wallet";

export const COIN_WITHDRAWAL_STATUSES = ["pending", "approved", "completed", "rejected"] as const;

export function toClientCoinWithdrawal(
  w: CoinWithdrawal & { user?: { id: string; name: string; phone: string; email: string | null } },
  opts: { full?: boolean } = {},
) {
  return {
    id: w.publicId,
    coins: w.coins,
    valuePkr: w.valuePkr,
    method: w.method,
    accountTitle: w.accountTitle,
    accountNumber: opts.full ? w.accountNumber : maskAccount(w.accountNumber),
    bankName: w.bankName,
    status: w.status,
    adminNote: w.adminNote,
    paidRef: w.paidRef,
    decidedAt: w.decidedAt?.toISOString() ?? null,
    createdAt: w.createdAt.toISOString(),
    customer: w.user ? { id: w.user.id, name: w.user.name, phone: w.user.phone, email: w.user.email } : null,
  };
}

export type ClientCoinWithdrawal = ReturnType<typeof toClientCoinWithdrawal>;
