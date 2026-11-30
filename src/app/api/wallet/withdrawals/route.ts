import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { postWallet, toClientWithdrawal, WalletError, WITHDRAWAL_METHODS } from "@/lib/wallet";
import { logActivity } from "@/lib/activity";

const bodySchema = z
  .object({
    amountPkr: z.number().int().positive(),
    method: z.enum(WITHDRAWAL_METHODS),
    accountTitle: z.string().trim().min(3).max(80),
    accountNumber: z.string().trim().max(34),
    bankName: z.string().trim().max(60).optional(),
  })
  .superRefine((v, ctx) => {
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
  });

/**
 * Asks Solangi to pay wallet money out. The amount leaves the wallet at once
 * (so it can't be spent twice) and comes back if the admin rejects it.
 */
export async function POST(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the withdrawal details", 400);
  const input = parsed.data;

  const site = await prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { minWithdrawalPkr: true } });
  const min = site?.minWithdrawalPkr ?? 500;
  if (input.amountPkr < min) {
    return jsonError(`The minimum withdrawal is Rs ${min.toLocaleString("en-PK")}`, 400);
  }
  const open = await prisma.withdrawalRequest.count({ where: { userId: session.sub, status: "requested" } });
  if (open) return jsonError("You already have a withdrawal waiting. Wait for it to be paid first.", 409);

  let publicId = "";
  for (let attempt = 0; attempt < 5 && !publicId; attempt++) {
    const candidate = `W-${100000 + Math.floor(Math.random() * 900000)}`;
    if (!(await prisma.withdrawalRequest.findUnique({ where: { publicId: candidate } }))) publicId = candidate;
  }
  if (!publicId) return jsonError("Could not create the request, try again", 500);

  try {
    const created = await prisma.$transaction(async (tx) => {
      await postWallet(tx, {
        userId: session.sub,
        amountPkr: -input.amountPkr,
        kind: "withdrawal",
        refType: "withdrawal",
        refId: publicId,
      });
      return tx.withdrawalRequest.create({
        data: {
          publicId,
          userId: session.sub,
          amountPkr: input.amountPkr,
          method: input.method,
          accountTitle: input.accountTitle,
          accountNumber: input.accountNumber.replace(/[\s-]/g, "").toUpperCase(),
          bankName: input.method === "bank" ? (input.bankName ?? "") : "",
        },
      });
    });
    await logActivity(session.sub, "withdrawal_requested", publicId, req);
    return jsonOk({ withdrawal: toClientWithdrawal(created, { full: true }) });
  } catch (err) {
    if (err instanceof WalletError) return jsonError(err.message, 409);
    throw err;
  }
}
