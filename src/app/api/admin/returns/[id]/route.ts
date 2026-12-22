import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { toClientReturn } from "@/lib/returns";
import { notify, notifyCoinEvents } from "@/lib/notify";
import { logOrder } from "@/lib/order-events";
import { postWallet } from "@/lib/wallet";
import { awardOrderCoins, postCoins, reverseOrderCoins } from "@/lib/coins";

const bodySchema = z.object({
  action: z.enum(["approve", "reject", "refunded", "replaced"]),
  refundPkr: z.number().int().min(0).optional(),
  note: z.string().trim().max(500).optional(),
  /** With "refunded": paid by hand (manual) or credited to the customer's wallet */
  method: z.enum(["manual", "wallet"]).optional(),
});

const ALLOWED_FROM: Record<string, string[]> = {
  approve: ["requested"],
  reject: ["requested", "approved"],
  refunded: ["approved"],
  replaced: ["approved"],
};

/**
 * requested → approved (refund amount set) → refunded (money sent by hand).
 * requested or approved → rejected (a note is required).
 * approved → replaced (the customer got the item again; nothing is refunded).
 * A refunded order drops out of the seller's earnings.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid return update", 400);
  const { action, note } = parsed.data;

  const { id } = await ctx.params;
  const existing = await prisma.returnRequest.findUnique({
    where: { id },
    include: { order: { select: { publicId: true, totalPkr: true, summary: true } } },
  });
  if (!existing) return jsonError("Return not found", 404);
  if (!ALLOWED_FROM[action].includes(existing.status)) {
    return jsonError(`This return is already ${existing.status}`, 409);
  }
  if (action === "reject" && !note) return jsonError("Give the customer a reason", 400);

  const refundPkr = parsed.data.refundPkr ?? existing.refundPkr;
  if (refundPkr > existing.order.totalPkr) {
    return jsonError("The refund can't be more than the order total", 400);
  }

  const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : action;
  const method = action === "refunded" ? (parsed.data.method ?? "manual") : existing.refundMethod;
  const updated = await prisma.$transaction(async (tx) => {
    // Status check inside the transaction so a double click can't credit twice.
    const moved = await tx.returnRequest.updateMany({
      where: { id, status: existing.status },
      data: {
        status,
        refundPkr: action === "replaced" ? 0 : refundPkr,
        refundMethod: method,
        ...(note !== undefined ? { adminNote: note } : {}),
      },
    });
    if (moved.count !== 1) throw new Error("changed");
    // A returned order stops counting toward coins and rank as soon as the return is approved.
    if (action === "approve") await reverseOrderCoins(tx, existing.orderId);
    if (action === "refunded") {
      // The buyer doesn't keep coins for a refunded order, and gets back coins they spent on it.
      await reverseOrderCoins(tx, existing.orderId);
      const order = await tx.order.findUniqueOrThrow({
        where: { id: existing.orderId },
        select: { coinsRedeemed: true, publicId: true },
      });
      if (order.coinsRedeemed > 0) {
        await tx.order.update({ where: { id: existing.orderId }, data: { coinsRedeemed: 0 } });
        await postCoins(tx, {
          userId: existing.userId,
          amount: order.coinsRedeemed,
          kind: "redeem_refund",
          refType: "order",
          refId: order.publicId,
        });
      }
    }
    if (action === "refunded" && method === "wallet" && refundPkr > 0) {
      await postWallet(tx, {
        userId: existing.userId,
        amountPkr: refundPkr,
        kind: "refund",
        refType: "return",
        refId: existing.order.publicId,
        note: `Refund for order ${existing.order.publicId}`,
        createdById: gate.session.sub,
      });
    }
    await logOrder(
      { orderId: existing.orderId, action: `return_${status}` as "return_approved", actorRole: "admin", actorId: gate.session.sub, note },
      tx,
    );
    return tx.returnRequest.findUniqueOrThrow({
      where: { id },
      include: {
        order: { select: { publicId: true, totalPkr: true, summary: true } },
        user: { select: { name: true, phone: true, email: true } },
      },
    });
  }).catch((err) => {
    if (err instanceof Error && err.message === "changed") return null;
    throw err;
  });
  if (!updated) return jsonError("This return was just updated by someone else. Refresh and try again.", 409);

  // Rejected after approval: the order counts again, so its coins come back.
  if ((action === "reject" && existing.status === "approved") || action === "replaced") {
    await notifyCoinEvents(await awardOrderCoins(existing.orderId));
  }

  const sellers = await prisma.orderItem.findMany({
    where: { orderId: existing.orderId, itemStatus: { not: "cancelled" }, sellerId: { not: null } },
    distinct: ["sellerId"],
    select: { sellerId: true },
  });
  for (const s of sellers) {
    await notify(s.sellerId, { type: "seller_update", what: "return", name: existing.order.publicId, status, note: note || undefined });
  }
  await notify(existing.userId, {
    type: "return_update",
    order: existing.order.publicId,
    status,
    refundPkr,
    note: note || undefined,
    method,
  });
  return jsonOk({ return: toClientReturn(updated) });
}
