import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { postWallet, toClientWithdrawal } from "@/lib/wallet";
import { notify } from "@/lib/notify";

const bodySchema = z.object({
  action: z.enum(["paid", "rejected"]),
  /** Transfer reference (required when paid) */
  paidRef: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional(),
});

/**
 * The admin sends the money by hand, then records it here with the transfer
 * reference. Rejecting puts the amount back in the customer's wallet.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid withdrawal update", 400);
  const { action, paidRef, note } = parsed.data;
  if (action === "paid" && !paidRef) return jsonError("Enter the transfer reference", 400);
  if (action === "rejected" && !note) return jsonError("Tell the customer why", 400);

  const { id } = await ctx.params;
  const existing = await prisma.withdrawalRequest.findUnique({ where: { publicId: id } });
  if (!existing) return jsonError("Withdrawal not found", 404);
  if (existing.status !== "requested") return jsonError(`This withdrawal is already ${existing.status}`, 409);

  const updated = await prisma.$transaction(async (tx) => {
    const moved = await tx.withdrawalRequest.updateMany({
      where: { id: existing.id, status: "requested" },
      data: {
        status: action,
        paidRef: paidRef ?? "",
        adminNote: note ?? "",
        processedAt: new Date(),
      },
    });
    if (moved.count !== 1) return null;
    if (action === "rejected") {
      await postWallet(tx, {
        userId: existing.userId,
        amountPkr: existing.amountPkr,
        kind: "withdrawal_reversal",
        refType: "withdrawal",
        refId: existing.publicId,
        note: note ?? "",
        createdById: gate.session.sub,
      });
    }
    return tx.withdrawalRequest.findUniqueOrThrow({
      where: { id: existing.id },
      include: { user: { select: { name: true, phone: true, email: true } } },
    });
  });
  if (!updated) return jsonError("This withdrawal was just updated. Refresh and try again.", 409);

  await notify(existing.userId, {
    type: "withdrawal_update",
    withdrawal: existing.publicId,
    status: action,
    amountPkr: existing.amountPkr,
    note: action === "paid" ? `Reference: ${paidRef}${note ? ` · ${note}` : ""}` : note,
  });
  return jsonOk({ withdrawal: toClientWithdrawal(updated, { full: true }) });
}
