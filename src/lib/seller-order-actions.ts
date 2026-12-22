import { z } from "zod";
import { prisma } from "@/lib/db";
import { cancelLines, lockOrder, OrderError, trackingText } from "@/lib/order-map";
import { logOrder, type OrderAction } from "@/lib/order-events";
import { notify } from "@/lib/notify";
import { acceptHours, rankOf, rollUpStatus, SELLER_ORDER_INCLUDE, toSellerOrder } from "@/lib/seller-orders";

export const orderActionSchema = z.object({
  action: z.enum([
    "accept", "reject", "hold", "resume", "pack", "ready", "ship", "in_transit", "out_for_delivery", "failed",
    "tracking", "note", "cancel_accept", "cancel_decline",
  ]),
  /** Only these lines (accept, reject, pack and ship); all of the seller's lines when left out */
  lineIds: z.array(z.string()).max(50).optional(),
  note: z.string().trim().max(180).optional(),
  courier: z.string().trim().max(60).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
  parcel: z.string().trim().max(120).optional(),
});

export type OrderActionInput = z.infer<typeof orderActionSchema>;

/** One step a seller takes on their own lines. Throws OrderError with a message they can read. */
export async function sellerOrderAction(sellerId: string, publicId: string, input: OrderActionInput) {
  const { action, note } = input;
  const found = await prisma.order.findFirst({
    where: { publicId, items: { some: { sellerId } } },
    select: { id: true },
  });
  if (!found) throw new OrderError("Order not found");

  const result = await prisma.$transaction(async (tx) => {
    await lockOrder(found.id, tx);
    const order = await tx.order.findUniqueOrThrow({ where: { id: found.id }, include: { items: true } });
    const live = order.items.filter((i) => i.sellerId === sellerId && i.itemStatus !== "cancelled");
    const picked = input.lineIds?.length ? live.filter((i) => input.lineIds!.includes(i.id)) : live;
    const log = (what: OrderAction, text?: string, internal = false) =>
      logOrder({ orderId: order.id, sellerId, action: what, actorRole: "seller", actorId: sellerId, note: text, internal }, tx);
    const set = (ids: string[], data: object) => tx.orderItem.updateMany({ where: { id: { in: ids } }, data });
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

    if (action === "note") {
      if (!note) throw new OrderError("Write the note first");
      await log("note", note, true);
      return { before: order.status, tell: null };
    }
    if (order.status === "cancelled" || order.status === "delivered") {
      throw new OrderError(`This order is already ${order.status}`);
    }
    if (picked.length === 0) throw new OrderError("These items are already cancelled");

    const names = picked.length < live.length ? picked.map((i) => i.name).join(", ") : "";
    let tell: { status: string; note?: string } | null = null;

    switch (action) {
      case "accept": {
        const fresh = picked.filter((i) => !i.acceptedAt && i.itemStatus === "placed");
        if (!fresh.length) throw new OrderError("You have already accepted this order");
        await set(ids(fresh), { acceptedAt: new Date() });
        await log("accepted", names);
        tell = { status: "accepted" };
        break;
      }
      case "cancel_accept":
      case "reject": {
        if (action === "cancel_accept") {
          if (order.cancelRequest !== "requested") throw new OrderError("There is no cancellation request to answer");
          if (order.items.some((i) => i.sellerId !== sellerId && i.itemStatus !== "cancelled")) {
            throw new OrderError("This order has other sellers too, so Solangi answers this request");
          }
        } else if (!note || note.length < 5) {
          throw new OrderError("Give the customer a reason");
        }
        if (picked.some((i) => rankOf(i.itemStatus) >= 2)) throw new OrderError("Shipped items can't be cancelled");
        const reason = note || order.cancelNote;
        const whole = await cancelLines(order.id, ids(picked), tx);
        await log(picked.every((i) => !i.acceptedAt) ? "rejected" : "cancelled", [names, reason].filter(Boolean).join(": "));
        tell = { status: whole ? "cancelled" : "part_cancelled", note: reason };
        break;
      }
      case "cancel_decline": {
        if (order.cancelRequest !== "requested") throw new OrderError("There is no cancellation request to answer");
        if (order.items.some((i) => i.sellerId !== sellerId && i.itemStatus !== "cancelled")) {
          throw new OrderError("This order has other sellers too, so Solangi answers this request");
        }
        if (!note) throw new OrderError("Tell the customer why");
        await tx.order.update({ where: { id: order.id }, data: { cancelRequest: "declined" } });
        await log("cancel_declined", note);
        tell = { status: "cancel_declined", note };
        break;
      }
      case "hold": {
        if (!note) throw new OrderError("Say why the order is on hold");
        if (live.some((i) => rankOf(i.itemStatus) >= 2)) throw new OrderError("This order has already shipped");
        if (live.some((i) => !i.acceptedAt && i.itemStatus === "placed")) throw new OrderError("Accept the order first");
        await set(ids(live), { stage: "hold" });
        await log("hold", note);
        break;
      }
      case "resume": {
        if (!live.some((i) => i.stage === "hold")) throw new OrderError("This order isn't on hold");
        await set(ids(live.filter((i) => i.stage === "hold")), { stage: "" });
        await log("resumed");
        break;
      }
      case "pack":
      case "ship": {
        const from = action === "pack" ? "placed" : "packed";
        const lines = picked.filter((i) => i.itemStatus === from);
        if (!lines.length) {
          throw new OrderError(
            action === "ship" && picked.some((i) => i.itemStatus === "placed") ? "Pack the order before you ship it" : `Already ${action === "pack" ? "packed" : "shipped"}`,
          );
        }
        if (action === "pack" && lines.some((i) => !i.acceptedAt)) throw new OrderError("Accept the order first");
        if (lines.some((i) => i.stage === "hold")) throw new OrderError("This order is on hold. Take it off hold first.");
        if (order.cancelRequest === "requested") throw new OrderError("The customer asked to cancel. Answer that first.");
        await set(
          ids(lines),
          action === "pack"
            ? { itemStatus: "packed", stage: "", ...(input.parcel ? { parcel: input.parcel } : {}) }
            : { itemStatus: "shipped", stage: "", courier: input.courier || null, trackingNumber: input.trackingNumber || null },
        );
        await log(
          action === "pack" ? "packed" : "shipped",
          [names, action === "pack" ? input.parcel : [input.courier, input.trackingNumber].filter(Boolean).join(" ")].filter(Boolean).join(": "),
        );
        break;
      }
      case "ready": {
        const lines = live.filter((i) => i.itemStatus === "packed" && i.stage === "");
        if (!lines.length) throw new OrderError("Pack the order first");
        await set(ids(lines), { stage: "ready" });
        await log("ready");
        break;
      }
      case "in_transit":
      case "out_for_delivery":
      case "failed": {
        const lines = live.filter((i) => i.itemStatus === "shipped");
        if (!lines.length) throw new OrderError("Ship the order first");
        if (lines.every((i) => i.stage === action)) throw new OrderError("The order is already at this step");
        if (action === "failed" && !note) throw new OrderError("Say what went wrong with the delivery");
        await set(ids(lines), { stage: action });
        await log(action, note);
        if (action !== "in_transit") tell = { status: action, note };
        break;
      }
      case "tracking": {
        const lines = live.filter((i) => i.itemStatus === "shipped");
        if (!lines.length) throw new OrderError("Ship the order first");
        if (!input.trackingNumber) throw new OrderError("Enter the tracking number");
        await set(ids(lines), { courier: input.courier || null, trackingNumber: input.trackingNumber });
        await log("tracking", [input.courier, input.trackingNumber].filter(Boolean).join(" "));
        tell = { status: "shipped" };
        break;
      }
    }

    // The order follows its slowest line, and only ever forward.
    const now = await tx.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
    if (now.status !== "cancelled") {
      const rolled = rollUpStatus(now.items.map((i) => i.itemStatus));
      if (rankOf(rolled) > rankOf(now.status)) await tx.order.update({ where: { id: order.id }, data: { status: rolled } });
    }
    return { before: order.status, tell };
  });

  const order = await prisma.order.findUniqueOrThrow({ where: { id: found.id }, include: SELLER_ORDER_INCLUDE });
  const moved = order.status !== result.before && order.status !== "cancelled";
  const tell = result.tell ?? (moved ? { status: order.status } : null);
  if (tell) {
    await notify(order.userId, {
      type: "order_status",
      order: order.publicId,
      status: tell.status,
      tracking: tell.status === "shipped" ? trackingText(order.items) : undefined,
      note: "note" in tell ? tell.note : undefined,
    });
  }
  return toSellerOrder(order, sellerId, await acceptHours());
}
