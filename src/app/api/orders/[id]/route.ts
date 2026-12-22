import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { isOrderStatus, ORDER_STATUSES } from "@/lib/order-status";
import {
  OrderError,
  returnWindowDays,
  setOrderStatus,
  toClientOrder,
  trackingText,
} from "@/lib/order-map";
import { notify } from "@/lib/notify";
import { logOrder, toClientEvent } from "@/lib/order-events";
import { logActivity } from "@/lib/activity";
import { awardOrderCoins } from "@/lib/coins";
import { notifyCoinEvents } from "@/lib/notify";

const patchSchema = z.object({
  status: z.string().optional(),
  // Admin only: courier + tracking number for the whole order.
  courier: z.string().trim().max(60).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
  /** Why (cancellations). Shown to the customer and sellers. */
  note: z.string().trim().max(180).optional(),
  /** Customer: ask to cancel an order a seller has accepted. Admin: turn that request down. */
  cancelRequest: z.enum(["ask", "decline"]).optional(),
});

type Ctx = { params: Promise<{ id: string }> };

async function findOrder(id: string) {
  return prisma.order.findFirst({
    where: { OR: [{ publicId: id }, { id }] },
    include: { items: true, returns: true },
  });
}

export async function GET(_req: Request, ctx: Ctx) {
  const session = await getActiveSession();
  if (!session) return jsonError("Unauthorized", 401);
  const order = await findOrder((await ctx.params).id);
  if (!order || (session.role !== "admin" && order.userId !== session.sub)) {
    return jsonError("Order not found", 404);
  }
  // Admins also see who did what and when.
  const events =
    session.role === "admin"
      ? (await prisma.orderEvent.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "asc" } })).map(toClientEvent)
      : undefined;
  return jsonOk({ order: toClientOrder(order, { returnWindowDays: await returnWindowDays() }), events });
}

/**
 * Admin: any status, plus courier and tracking number.
 * Customer: may cancel their own order while it is still "placed".
 */
export async function PATCH(req: Request, ctx: Ctx) {
  const session = await getActiveSession();
  if (!session) return jsonError("Unauthorized", 401);

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid order update", 400);
  const { status, courier, trackingNumber, note, cancelRequest } = parsed.data;
  if (status !== undefined && !isOrderStatus(status)) {
    return jsonError(`Status must be one of: ${ORDER_STATUSES.join(", ")}`, 400);
  }
  const isAdmin = session.role === "admin";
  const tracking = courier !== undefined || trackingNumber !== undefined;
  if (!status && !tracking && !cancelRequest) return jsonError("Nothing to update", 400);

  const existing = await findOrder((await ctx.params).id);
  if (!existing) return jsonError("Order not found", 404);

  const reply = async () =>
    jsonOk({ order: toClientOrder((await findOrder(existing.id))!, { returnWindowDays: await returnWindowDays() }) });
  if (!isAdmin && existing.userId !== session.sub) return jsonError("Order not found", 404);

  if (cancelRequest === "ask") {
    if (isAdmin) return jsonError("Cancel the order instead", 400);
    if (!note || note.length < 5) return jsonError("Tell the seller why you want to cancel", 400);
    if (!toClientOrder(existing).canAskCancel) return jsonError("This order can't be cancelled any more", 409);
    const asked = await prisma.order.updateMany({
      where: { id: existing.id, cancelRequest: "", status: { in: ["placed", "packed"] } },
      data: { cancelRequest: "requested", cancelNote: note },
    });
    if (asked.count !== 1) return jsonError("This order can't be cancelled any more", 409);
    await logOrder({ orderId: existing.id, action: "cancel_requested", actorRole: "customer", actorId: session.sub, note });
    for (const sellerId of new Set(existing.items.filter((i) => i.itemStatus !== "cancelled").map((i) => i.sellerId))) {
      await notify(sellerId, { type: "seller_update", what: "order", name: existing.publicId, status: "cancel_requested", note });
    }
    return reply();
  }
  if (cancelRequest === "decline") {
    if (!isAdmin) return jsonError("Not allowed", 403);
    if (!note) return jsonError("Tell the customer why", 400);
    const declined = await prisma.order.updateMany({
      where: { id: existing.id, cancelRequest: "requested" },
      data: { cancelRequest: "declined" },
    });
    if (declined.count !== 1) return jsonError("There is no cancellation request to decline", 409);
    await logOrder({ orderId: existing.id, action: "cancel_declined", actorRole: "admin", actorId: session.sub, note });
    await notify(existing.userId, { type: "order_status", order: existing.publicId, status: "cancel_declined", note });
    return reply();
  }

  if (!isAdmin) {
    if (tracking || status !== "cancelled") return jsonError("You can only cancel an order", 403);
    if (!toClientOrder(existing).canCancel) {
      return jsonError("This order is already being prepared. Ask the seller to cancel it instead.", 409);
    }
  }

  try {
    if (tracking) {
      // Lines a seller already gave tracking for keep theirs.
      await prisma.orderItem.updateMany({
        where: {
          orderId: existing.id,
          itemStatus: { not: "cancelled" },
          OR: [{ sellerId: null }, { trackingNumber: null }, { trackingNumber: "" }],
        },
        data: {
          ...(courier !== undefined ? { courier: courier || null } : {}),
          ...(trackingNumber !== undefined ? { trackingNumber: trackingNumber || null } : {}),
        },
      });
    }

    const changed = status && status !== existing.status;
    if (changed) {
      await setOrderStatus(existing.id, status, { role: isAdmin ? "admin" : "customer", id: session.sub, note });
    } else if (tracking) {
      await logOrder({ orderId: existing.id, action: "tracking", actorRole: "admin", actorId: session.sub, note: [courier, trackingNumber].filter(Boolean).join(" ") });
    }
    if (changed && status === "delivered") {
      await notifyCoinEvents(await awardOrderCoins(existing.id));
    }

    const order = (await findOrder(existing.id))!;
    if (changed) {
      if (isAdmin) {
        await notify(order.userId, {
          type: "order_status",
          order: order.publicId,
          status: order.status,
          tracking: trackingText(order.items),
          note: note || undefined,
        });
      } else {
        await logActivity(session.sub, "order_cancelled", order.publicId, req);
      }
      // Sellers hear about the changes they didn't make themselves.
      if (status === "cancelled" || status === "delivered") {
        const sellers = existing.items.filter((i) => i.itemStatus !== "cancelled").map((i) => i.sellerId);
        for (const sellerId of new Set(sellers)) {
          await notify(sellerId, { type: "seller_update", what: "order", name: order.publicId, status, note: note || undefined });
        }
      }
    }
    return jsonOk({ order: toClientOrder(order, { returnWindowDays: await returnWindowDays() }) });
  } catch (err) {
    if (err instanceof OrderError) return jsonError(err.message, 409);
    console.error(err);
    return jsonError("Could not update order", 500);
  }
}
