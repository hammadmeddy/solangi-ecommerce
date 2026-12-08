import { z } from "zod";

export const PAYOUT_METHODS = ["jazzcash", "easypaisa", "bank"] as const;

/** Where a customer wants money sent: JazzCash/Easypaisa number or bank IBAN. */
export const payoutAccountFields = {
  method: z.enum(PAYOUT_METHODS),
  accountTitle: z.string().trim().min(3).max(80),
  accountNumber: z.string().trim().max(34),
  bankName: z.string().trim().max(60).optional(),
};

export function checkPayoutAccount(
  v: { method: (typeof PAYOUT_METHODS)[number]; accountNumber: string; bankName?: string },
  ctx: z.RefinementCtx,
) {
  const digits = v.accountNumber.replace(/[\s-]/g, "");
  if (v.method === "bank") {
    // IBAN (PK + 22) or a plain account number.
    if (!/^(PK\d{2}[A-Z]{4}\d{16}|\d{8,20})$/i.test(digits)) {
      ctx.addIssue({ code: "custom", path: ["accountNumber"], message: "Enter a valid IBAN or account number" });
    }
    if (!v.bankName) ctx.addIssue({ code: "custom", path: ["bankName"], message: "Enter the bank name" });
  } else if (!/^03\d{9}$/.test(digits)) {
    ctx.addIssue({ code: "custom", path: ["accountNumber"], message: "Enter the 11-digit mobile account number (03xxxxxxxxx)" });
  }
}

export function normalizeAccountNumber(n: string) {
  return n.replace(/[\s-]/g, "").toUpperCase();
}
