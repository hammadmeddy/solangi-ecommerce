import type { OrderItem, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { SellerOrder } from "@/lib/seller";

const RANK: Record<string, number> = { placed: 0, packed: 1, shipped: 2, delivered: 3 };

export function rankOf(status: string) {
  return RANK[status] ?? -1;
}

/** The slowest line decides how far the order as a whole has got. */
export function rollUpStatus(itemStatuses: string[]): string {
  const live = itemStatuses.filter((s) => s !== "cancelled");
  if (live.length === 0) return "cancelled";
  return live.reduce((min, s) => (rankOf(s) < rankOf(min) ? s : min), live[0]);
}

function cityFrom(addressLabel: string) {
  // addressLabel is "Label: Name, line1, line2, City, Province" (newer orders)
  // or "Label — City" (older ones). Show the city part only.
  const dash = addressLabel.split(" — ");
  if (dash.length > 1) return dash[dash.length - 1];
  const parts = addressLabel.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : "";
}

export const SELLER_ORDER_INCLUDE = {
  items: { include: { product: { select: { sku: true, imageUrl: true } } } },
  returns: true,
} satisfies Prisma.OrderInclude;

type SellerOrderRow = Prisma.OrderGetPayload<{ include: typeof SELLER_ORDER_INCLUDE }>;

export async function acceptHours() {
  const site = await prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { acceptHours: true } });
  return site?.acceptHours ?? 24;
}

/** What the seller gets for a line: the price, less their own coupon and the commission. */
export function lineNet(i: Pick<OrderItem, "qty" | "pricePkr" | "sellerOffPkr" | "commissionPkr">) {
  return i.qty * i.pricePkr - i.sellerOffPkr - i.commissionPkr;
}

export function toSellerOrder(order: SellerOrderRow, sellerId: string, hours: number): SellerOrder {
  const mine = order.items.filter((i) => i.sellerId === sellerId);
  const live = mine.filter((i) => i.itemStatus !== "cancelled");
  const status = order.status === "cancelled" ? "cancelled" : rollUpStatus(mine.map((i) => i.itemStatus));
  const accepted = live.length > 0 && live.every((i) => i.acceptedAt || rankOf(i.itemStatus) >= 1);
  // Buyer contact details are shared once the seller has taken the order on.
  const reveal = accepted && status !== "cancelled";
  const sum = (f: (i: OrderItem) => number) => live.reduce((n, i) => n + f(i), 0);
  const only = order.items.every((i) => i.sellerId === sellerId || i.itemStatus === "cancelled");
  return {
    id: order.publicId,
    placedAt: order.createdAt.toISOString().slice(0, 10),
    placedTime: order.createdAt.toISOString(),
    buyer: order.customerName || "Solangi customer",
    city: cityFrom(order.addressLabel),
    address: reveal ? order.addressLabel : null,
    phone: reveal ? order.phone : null,
    orderStatus: order.status,
    status,
    accepted,
    acceptBy: status === "placed" && !accepted ? new Date(order.createdAt.getTime() + hours * 3_600_000).toISOString() : null,
    stage: live.find((i) => i.stage)?.stage ?? "",
    payment: order.payment,
    customerNote: order.customerNote,
    cancelRequest: order.cancelRequest,
    cancelNote: order.cancelNote,
    /** The seller may answer the request when nobody else is selling in this order */
    canAnswerCancel: order.cancelRequest === "requested" && only,
    returnStatus: order.returns.length ? order.returns[order.returns.length - 1].status : null,
    deliveredAt: order.deliveredAt?.toISOString() ?? null,
    totalPkr: sum((i) => i.qty * i.pricePkr),
    offPkr: sum((i) => i.sellerOffPkr),
    commissionPkr: sum((i) => i.commissionPkr),
    netPkr: sum(lineNet),
    summary: mine.map((i) => `${i.name} × ${i.qty}`).join(" · "),
    courier: mine.find((i) => i.courier)?.courier ?? null,
    trackingNumber: mine.find((i) => i.trackingNumber)?.trackingNumber ?? null,
    parcel: mine.find((i) => i.parcel)?.parcel ?? "",
    lines: mine.map((i) => ({
      id: i.id,
      name: i.name,
      qty: i.qty,
      pricePkr: i.pricePkr,
      itemStatus: i.itemStatus,
      model: i.model,
      sku: i.product?.sku ?? "",
      imageUrl: i.product?.imageUrl ?? null,
    })),
  };
}
