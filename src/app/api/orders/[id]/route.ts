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
import { logActivity } from "@/lib/activity";
import { awardOrderCoins } from "@/lib/coins";
import { notifyCoinEvents } from "@/lib/notify";

const patchSchema = z.object({
  status: z.string().optional(),
  // Admin only: courier + tracking number for the whole order.
  courier: z.string().trim().max(60).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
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
  return jsonOk({ order: toClientOrder(order, { returnWindowDays: await returnWindowDays() }) });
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
  const { status, courier, trackingNumber } = parsed.data;
  if (status !== undefined && !isOrderStatus(status)) {
    return jsonError(`Status must be one of: ${ORDER_STATUSES.join(", ")}`, 400);
  }
  const isAdmin = session.role === "admin";
  const tracking = courier !== undefined || trackingNumber !== undefined;
  if (!status && !tracking) return jsonError("Nothing to update", 400);

  const existing = await findOrder((await ctx.params).id);
  if (!existing) return jsonError("Order not found", 404);

  if (!isAdmin) {
    if (existing.userId !== session.sub) return jsonError("Order not found", 404);
    if (tracking || status !== "cancelled") return jsonError("You can only cancel an order", 403);
    if (existing.status !== "placed") {
      return jsonError("This order is already being prepared and can't be cancelled", 409);
    }
  }

  try {
    if (tracking) {
      // Lines a seller already gave tracking for keep theirs.
      await prisma.orderItem.updateMany({
        where: {
          orderId: existing.id,
          OR: [{ sellerId: null }, { trackingNumber: null }, { trackingNumber: "" }],
        },
        data: {
          ...(courier !== undefined ? { courier: courier || null } : {}),
          ...(trackingNumber !== undefined ? { trackingNumber: trackingNumber || null } : {}),
        },
      });
    }

    const changed = status && status !== existing.status;
    if (changed) await setOrderStatus(existing.id, status);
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
        });
      } else {
        await logActivity(session.sub, "order_cancelled", order.publicId, req);
      }
    }
    return jsonOk({ order: toClientOrder(order, { returnWindowDays: await returnWindowDays() }) });
  } catch (err) {
    if (err instanceof OrderError) return jsonError(err.message, 409);
    console.error(err);
    return jsonError("Could not update order", 500);
  }
}
