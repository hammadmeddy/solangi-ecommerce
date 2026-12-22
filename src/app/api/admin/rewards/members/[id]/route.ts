import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { checkRankUp, CoinError, postCoins, rankStart, toClientCoinTxn } from "@/lib/coins";
import { notifyCoinEvents } from "@/lib/notify";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const { id } = await ctx.params;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, phone: true, coinBalance: true, coinsEarnedTotal: true, rankLevel: true, rankStartCoins: true },
  });
  if (!user) return jsonError("User not found", 404);
  const [levels, txns, grants] = await Promise.all([
    prisma.rankLevel.findMany(),
    prisma.coinTransaction.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.rewardGrant.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" } }),
  ]);
  return jsonOk({
    user: { ...user, rankCoins: user.coinsEarnedTotal - rankStart(user, levels) },
    transactions: txns.map(toClientCoinTxn),
    rewards: grants.map((g) => ({
      id: g.id,
      level: g.level,
      rankName: g.rankName,
      amountPkr: g.amountPkr,
      gift: g.gift,
      status: g.status,
      createdAt: g.createdAt.toISOString(),
      decidedAt: g.decidedAt?.toISOString() ?? null,
    })),
  });
}

const adjustSchema = z.object({
  amount: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 10_000_000, "Enter a number of coins"),
  note: z.string().trim().min(3, "A reason is required").max(240),
});

/**
 * Manual coin credit or debit with a reason. Credits count toward the rank
 * (and can pay a rank reward); debits can't take the balance below zero.
 */
export async function POST(req: Request, ctx: Ctx) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = adjustSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Enter coins and a reason", 400);
  const { id } = await ctx.params;
  const user = await prisma.user.findUnique({ where: { id }, select: { status: true } });
  if (!user || user.status === "deleted") return jsonError("User not found", 404);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const txn = await postCoins(tx, {
        userId: id,
        amount: parsed.data.amount,
        kind: parsed.data.amount > 0 ? "admin_credit" : "admin_debit",
        note: parsed.data.note,
        createdById: gate.session.sub,
      });
      const rankUps = parsed.data.amount > 0 ? await checkRankUp(tx, id) : [];
      return { txn, rankUps };
    });
    await notifyCoinEvents({ rankUps: result.rankUps });
    return jsonOk({ transaction: toClientCoinTxn(result.txn), coinBalance: result.txn.balanceAfter, rankUps: result.rankUps });
  } catch (err) {
    if (err instanceof CoinError) return jsonError("That would take the coin balance below zero", 409);
    throw err;
  }
}
