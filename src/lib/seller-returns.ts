import type { Prisma } from "@prisma/client";

export function sellerReturnInclude(sellerId: string) {
  return {
    order: { select: { publicId: true, totalPkr: true, items: { where: { sellerId, itemStatus: { not: "cancelled" } } } } },
    responses: { where: { sellerId } },
  } satisfies Prisma.ReturnRequestInclude;
}

type Row = Prisma.ReturnRequestGetPayload<{ include: ReturnType<typeof sellerReturnInclude> }>;

/** A return as the seller sees it: their own items, and no customer contact details. */
export function sellerReturn(r: Row) {
  const mine = r.responses[0];
  return {
    id: r.id,
    order: r.order.publicId,
    items: r.order.items.map((i) => ({ name: i.name, qty: i.qty })),
    valuePkr: r.order.items.reduce((n, i) => n + i.qty * i.pricePkr, 0),
    reason: r.reason,
    details: r.details,
    imageUrl: r.imageUrl,
    wants: r.wants,
    status: r.status,
    refundPkr: r.status === "requested" ? null : r.refundPkr,
    refundMethod: r.refundMethod,
    adminNote: r.adminNote,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    answer: mine?.answer ?? "",
    message: mine?.message ?? "",
    evidenceUrl: mine?.imageUrl ?? null,
    condition: mine?.condition ?? "",
    receivedAt: mine?.receivedAt?.toISOString() ?? null,
  };
}

export type SellerReturn = ReturnType<typeof sellerReturn>;
