import type { Order, ReturnRequest, User } from "@prisma/client";

export const RETURN_REASONS = [
  "damaged",
  "wrong_item",
  "not_as_described",
  "changed_mind",
  "other",
] as const;

export const RETURN_STATUSES = ["requested", "approved", "rejected", "refunded"] as const;

type ReturnRow = ReturnRequest & {
  order: Pick<Order, "publicId" | "totalPkr" | "summary">;
  user?: Pick<User, "name" | "phone" | "email">;
};

export function toClientReturn(r: ReturnRow) {
  return {
    id: r.id,
    order: r.order.publicId,
    orderTotalPkr: r.order.totalPkr,
    summary: r.order.summary,
    reason: r.reason,
    details: r.details,
    imageUrl: r.imageUrl,
    status: r.status,
    refundPkr: r.refundPkr,
    refundMethod: r.refundMethod,
    adminNote: r.adminNote,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    customer: r.user ? { name: r.user.name, phone: r.user.phone, email: r.user.email } : null,
  };
}

export type ClientReturn = ReturnType<typeof toClientReturn>;
