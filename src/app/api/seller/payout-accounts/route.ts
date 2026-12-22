import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { checkPayoutAccount, normalizeAccountNumber, payoutAccountFields } from "@/lib/payout-account";
import { payoutRules, toClientAccount } from "@/lib/seller-payouts";
import { confirmPassword } from "@/lib/confirm-password";
import { logSeller } from "@/lib/seller-business";

const schema = z
  .object({ ...payoutAccountFields, password: z.string().max(200) })
  .superRefine((v, ctx) => checkPayoutAccount(v, ctx));

/** Adds an account to be paid into. The password is asked again, and Solangi checks it before use. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const userId = gate.session.sub;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the account details", 400);
  const { method, accountTitle, bankName, password } = parsed.data;
  if (!((await payoutRules()).methods as string[]).includes(method)) return jsonError("This way of paying is switched off", 409);
  const bad = await confirmPassword(userId, password);
  if (bad) return bad;
  const accountNumber = normalizeAccountNumber(parsed.data.accountNumber);
  const mine = await prisma.payoutAccount.findMany({ where: { userId } });
  if (mine.length >= 5) return jsonError("You can keep up to 5 accounts. Remove one first.", 409);
  if (mine.some((a) => a.method === method && a.accountNumber === accountNumber)) return jsonError("You have already added this account", 409);
  const account = await prisma.$transaction(async (tx) => {
    const row = await tx.payoutAccount.create({
      data: { userId, method, accountTitle, accountNumber, bankName: method === "bank" ? (bankName ?? "") : "", isDefault: mine.length === 0 },
    });
    await logSeller(tx, { userId, scope: "account", refKey: row.id, action: "added", note: `${method} ${accountNumber.slice(-4)}` });
    return row;
  });
  return jsonOk({ account: toClientAccount(account) }, { status: 201 });
}
