import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { postCoins } from "@/lib/coins";
import { toClientCoinWithdrawal } from "@/lib/coin-withdrawals";
import { notify } from "@/lib/notify";

const bodySchema = z.object({
  action: z.enum(["approve", "complete", "reject"]),
  paidRef: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional(),
});

const FROM: Record<string, string[]> = {
  approve: ["pending"],
  complete: ["approved"],
  reject: ["pending", "approved"],
};
const TO: Record<string, string> = { approve: "approved", complete: "completed", reject: "rejected" };

/**
 * pending → approved → completed (money sent by hand, with its reference)
 * pending or approved → rejected (reason required; coins go back to the customer)
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid cash-out update", 400);
  const { action, paidRef, note } = parsed.data;
  if (action === "complete" && !paidRef) return jsonError("Enter the transfer reference", 400);
  if (action === "reject" && !note) return jsonError("Tell the customer why", 400);

  const { id } = await ctx.params;
  const existing = await prisma.coinWithdrawal.findUnique({ where: { publicId: id } });
  if (!existing) return jsonError("Cash-out not found", 404);
  if (!FROM[action].includes(existing.status)) return jsonError(`This cash-out is already ${existing.status}`, 409);

  const status = TO[action];
  const updated = await prisma.$transaction(async (tx) => {
    const moved = await tx.coinWithdrawal.updateMany({
      where: { id: existing.id, status: existing.status },
      data: {
        status,
        decidedAt: new Date(),
        ...(paidRef ? { paidRef } : {}),
        ...(note !== undefined ? { adminNote: note } : {}),
      },
    });
    if (moved.count !== 1) return null;
    if (action === "reject") {
      await postCoins(tx, {
        userId: existing.userId,
        amount: existing.coins,
        kind: "withdrawal_reversal",
        refId: existing.publicId,
        note: note ?? "",
        createdById: gate.session.sub,
      });
    }
    return tx.coinWithdrawal.findUniqueOrThrow({
      where: { id: existing.id },
      include: { user: { select: { id: true, name: true, phone: true, email: true } } },
    });
  });
  if (!updated) return jsonError("This cash-out was just updated. Refresh and try again.", 409);

  await notify(existing.userId, {
    type: "coin_withdrawal_update",
    withdrawal: existing.publicId,
    status,
    coins: existing.coins,
    valuePkr: existing.valuePkr,
    note: action === "complete" ? `Reference: ${paidRef}${note ? ` · ${note}` : ""}` : note,
  });
  return jsonOk({ withdrawal: toClientCoinWithdrawal(updated, { full: true }) });
}
