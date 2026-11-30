import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { postWallet, toClientWalletTxn, WalletError } from "@/lib/wallet";
import { notify } from "@/lib/notify";

type Ctx = { params: Promise<{ id: string }> };

/** One user's wallet: balance and full history. */
export async function GET(_req: Request, ctx: Ctx) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const { id } = await ctx.params;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, phone: true, email: true, walletBalancePkr: true },
  });
  if (!user) return jsonError("User not found", 404);
  const txns = await prisma.walletTransaction.findMany({
    where: { userId: id },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return jsonOk({ user, transactions: txns.map(toClientWalletTxn) });
}

const adjustSchema = z.object({
  /** Positive adds money, negative removes it */
  amountPkr: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 1_000_000, "Enter an amount"),
  note: z.string().trim().min(3, "A reason is required").max(240),
});

/** Manual credit or debit, always with a reason that the customer can see. */
export async function POST(req: Request, ctx: Ctx) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = adjustSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Enter an amount and a reason", 400);
  const { id } = await ctx.params;
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!user || user.status === "deleted") return jsonError("User not found", 404);

  const { amountPkr, note } = parsed.data;
  try {
    const txn = await prisma.$transaction((tx) =>
      postWallet(tx, {
        userId: id,
        amountPkr,
        kind: amountPkr > 0 ? "admin_credit" : "admin_debit",
        note,
        createdById: gate.session.sub,
      }),
    );
    if (amountPkr > 0) {
      await notify(id, { type: "wallet_credit", amountPkr, kind: "admin_credit", note });
    }
    return jsonOk({ transaction: toClientWalletTxn(txn), balancePkr: txn.balanceAfter });
  } catch (err) {
    if (err instanceof WalletError) return jsonError("That would take the balance below zero", 409);
    throw err;
  }
}
