import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { PAYOUT_MOVES, toClientPayout } from "@/lib/seller-payouts";
import { payoutRef } from "@/lib/earnings";
import { logSeller } from "@/lib/seller-business";
import { notify } from "@/lib/notify";

const bodySchema = z.object({
  action: z.enum(["review", "approve", "process", "paid", "reject", "fail", "reverse"]),
  /** Transfer reference, needed when marking it paid */
  paidRef: z.string().trim().max(80).optional(),
  /** Needed for reject, fail and reverse */
  reason: z.string().trim().max(180).optional(),
});
type Params = { params: Promise<{ id: string }> };

/** Moves a payout along. The transfer itself happens outside Solangi; rejected, failed and reversed ones go back to the seller's balance. */
export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;
  const { id } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid payout update", 400);
  const { action, paidRef, reason } = parsed.data;
  if (action === "paid" && !paidRef) return jsonError("Enter the transfer reference", 400);
  if (["reject", "fail", "reverse"].includes(action) && !reason) return jsonError("Tell the seller why", 400);

  const existing = await prisma.payout.findUnique({ where: { id } });
  if (!existing) return jsonError("Payout not found", 404);
  const move = PAYOUT_MOVES[action];
  if (!move.from.includes(existing.status)) return jsonError(`This payout is already ${existing.status.replace("_", " ")}`, 409);

  const payout = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const moved = await tx.payout.updateMany({
      where: { id, status: existing.status },
      data: {
        status: move.to,
        decidedAt: now,
        ...(action === "paid" ? { paidAt: now, paidRef } : {}),
        ...(reason ? { reason } : {}),
      },
    });
    if (moved.count !== 1) return null;
    await logSeller(tx, { userId: existing.sellerId, scope: "payout", refKey: id, action: move.to, note: paidRef ?? reason, byAdmin: true });
    return tx.payout.findUniqueOrThrow({ where: { id } });
  });
  if (!payout) return jsonError("This payout was just updated. Refresh and try again.", 409);

  await notify(existing.sellerId, {
    type: "seller_update",
    what: "payout",
    name: payoutRef(existing),
    status: move.to,
    amountPkr: existing.amountPkr,
    note: paidRef ? `Reference: ${paidRef}` : reason,
  });
  return jsonOk({ payout: toClientPayout(payout, { full: true }) });
}

/** Deletes a payout the admin recorded by mistake (only while still pending). */
export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;
  const { id } = await params;
  const existing = await prisma.payout.findUnique({ where: { id } });
  if (!existing) return jsonError("Payout not found", 404);
  if (existing.source === "seller") return jsonError("Reject the seller's request instead, so they know why", 409);
  const gone = await prisma.payout.deleteMany({ where: { id, status: "pending" } });
  if (!gone.count) return jsonError("Only payouts that are still pending can be deleted", 409);
  return jsonOk({ ok: true });
}
