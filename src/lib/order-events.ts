import type { OrderEvent, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export type OrderAction =
  | "placed" | "accepted" | "rejected" | "cancelled" | "hold" | "resumed" | "packed" | "ready" | "shipped"
  | "in_transit" | "out_for_delivery" | "failed" | "delivered" | "tracking" | "note"
  | "cancel_requested" | "cancel_declined" | "return_requested" | "return_answered" | "return_received"
  | "return_approved" | "return_rejected" | "return_refunded" | "return_replaced";

type EventInput = {
  orderId: string;
  action: OrderAction;
  actorRole: "customer" | "seller" | "admin" | "system";
  actorId?: string | null;
  sellerId?: string | null;
  note?: string | null;
  internal?: boolean;
};

export async function logOrder(e: EventInput, tx: Prisma.TransactionClient = prisma) {
  await tx.orderEvent.create({ data: { ...e, note: (e.note ?? "").slice(0, 180) } });
}

export function toClientEvent(e: OrderEvent) {
  return {
    id: e.id,
    action: e.action,
    actorRole: e.actorRole,
    note: e.note,
    internal: e.internal,
    at: e.createdAt.toISOString(),
  };
}

export type ClientOrderEvent = ReturnType<typeof toClientEvent>;
