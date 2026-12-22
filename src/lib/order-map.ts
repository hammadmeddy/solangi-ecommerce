import type { Order, OrderItem, Prisma, ReturnRequest } from "@prisma/client";
import { prisma } from "@/lib/db";
import { releaseCoupon } from "@/lib/coupons";
import { postWallet } from "@/lib/wallet";
import { postCoins, reverseOrderCoins } from "@/lib/coins";

type OrderWithItems = Order & { items: OrderItem[]; returns?: ReturnRequest[] };

export async function returnWindowDays(tx: Prisma.TransactionClient = prisma) {
  const site = await tx.siteSetting.findUnique({
    where: { id: "solo" },
    select: { returnWindowDays: true },
  });
  return site?.returnWindowDays ?? 7;
}

/** Last day a return can be requested, or null if the order isn't delivered. */
export function returnDeadline(o: Pick<Order, "status" | "deliveredAt" | "updatedAt">, windowDays: number) {
  if (o.status !== "delivered") return null;
  const from = o.deliveredAt ?? o.updatedAt;
  return new Date(from.getTime() + windowDays * 86_400_000);
}

/** One shape for orders across the customer, seller and admin APIs. */
export function toClientOrder(
  o: OrderWithItems,
  opts: { returnWindowDays?: number; coinsExpected?: number } = {},
) {
  const latestReturn = o.returns?.length
    ? [...o.returns].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]
    : null;
  const deadline =
    opts.returnWindowDays != null ? returnDeadline(o, opts.returnWindowDays) : null;
  return {
    id: o.publicId,
    placedAt: o.createdAt.toISOString().slice(0, 10),
    updatedAt: o.updatedAt.toISOString(),
    status: o.status,
    totalPkr: o.totalPkr,
    itemCount: o.itemCount,
    summary: o.summary,
    payment: o.payment,
    addressLabel: o.addressLabel,
    customerName: o.customerName,
    phone: o.phone,
    couponCode: o.couponCode,
    discountPkr: o.discountPkr,
    walletPaidPkr: o.walletPaidPkr,
    coinsRedeemed: o.coinsRedeemed,
    coinDiscountPkr: o.coinDiscountPkr,
    coinsAwarded: o.coinsAwarded,
    /** Coins the buyer will get when this order is delivered (open orders only) */
    coinsExpected: opts.coinsExpected ?? 0,
    /** What the rider collects in cash */
    codDuePkr: o.totalPkr - o.walletPaidPkr,
    deliveredAt: o.deliveredAt?.toISOString() ?? null,
    returnStatus: latestReturn?.status ?? null,
    // A rejected return can't be requested again; anything else blocks a second one.
    canReturn: Boolean(deadline && deadline > new Date() && !latestReturn),
    returnUntil: deadline ? deadline.toISOString().slice(0, 10) : null,
    lines: o.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      name: i.name,
      qty: i.qty,
      pricePkr: i.pricePkr,
      sellerId: i.sellerId,
      itemStatus: i.itemStatus,
      courier: i.courier,
      trackingNumber: i.trackingNumber,
    })),
  };
}

export type ClientOrder = ReturnType<typeof toClientOrder>;

/**
 * Commission % on a seller's product. The first rate the admin has set wins:
 * the seller's own, the marketplace model in this category, the model, the
 * category, then the site default.
 * Solangi's own products (no seller) carry no commission.
 */
export async function commissionPctFor(
  sellerId: string | null,
  categoryId?: string | null,
  tx: Prisma.TransactionClient = prisma,
  model?: string | null,
): Promise<number> {
  if (!sellerId) return 0;
  const store = await tx.sellerStore.findUnique({
    where: { userId: sellerId },
    select: { commissionPct: true },
  });
  if (store?.commissionPct != null) return store.commissionPct;
  if (model) {
    const rules = await tx.modelCommission.findMany({
      where: { model, categoryId: { in: ["", ...(categoryId ? [categoryId] : [])] } },
    });
    const rule = rules.find((r) => r.categoryId !== "") ?? rules[0];
    if (rule) return rule.commissionPct;
  }
  if (categoryId) {
    const category = await tx.category.findUnique({
      where: { id: categoryId },
      select: { commissionPct: true },
    });
    if (category?.commissionPct != null) return category.commissionPct;
  }
  const site = await tx.siteSetting.findUnique({
    where: { id: "solo" },
    select: { defaultCommissionPct: true },
  });
  return site?.defaultCommissionPct ?? 10;
}

/** Puts stock back for every line of an order (used on cancel). */
export async function restockOrder(orderId: string, tx: Prisma.TransactionClient) {
  const items = await tx.orderItem.findMany({ where: { orderId } });
  for (const item of items) {
    if (!item.productId) continue;
    const product = await tx.product.findUnique({ where: { id: item.productId } });
    if (!product) continue;
    const stock = product.stock + item.qty;
    await tx.product.update({
      where: { id: product.id },
      data: {
        stock,
        stockLabel: stock > 0 ? "In stock" : "Out of stock",
        ...(product.status === "out" && stock > 0 ? { status: "active" } : {}),
      },
    });
  }
}

/**
 * Changes an order's status, keeping line statuses and stock in step.
 * Cancelling restocks; un-cancelling is not allowed (stock may be gone).
 */
export async function setOrderStatus(orderId: string, status: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (existing.status === "cancelled" && status !== "cancelled") {
      throw new OrderError("A cancelled order cannot be reopened");
    }
    if (status === "cancelled" && existing.status !== "cancelled") {
      await restockOrder(orderId, tx);
      await releaseCoupon(existing.couponCode, tx);
      // Coins spent on the order come back; coins it earned (late cancel) are taken back.
      if (existing.coinsRedeemed > 0 && existing.userId) {
        await postCoins(tx, {
          userId: existing.userId,
          amount: existing.coinsRedeemed,
          kind: "redeem_refund",
          refType: "order",
          refId: existing.publicId,
        });
      }
      await reverseOrderCoins(tx, orderId);
      // Money paid from the wallet goes straight back to it.
      if (existing.walletPaidPkr > 0 && existing.userId) {
        await postWallet(tx, {
          userId: existing.userId,
          amountPkr: existing.walletPaidPkr,
          kind: "order_refund",
          refType: "order",
          refId: existing.publicId,
        });
      }
    }
    // Delivered/cancelled apply to every line. Earlier steps only pull lines
    // forward, so a seller who already shipped is not moved back.
    const steps = ["placed", "packed", "shipped"];
    const lower =
      status === "cancelled" || status === "delivered"
        ? undefined
        : steps.slice(0, Math.max(0, steps.indexOf(status)));
    await tx.orderItem.updateMany({
      where: { orderId, ...(lower ? { itemStatus: { in: lower } } : {}) },
      data: { itemStatus: status },
    });
    return tx.order.update({
      where: { id: orderId },
      data: {
        status,
        ...(status === "delivered" && existing.status !== "delivered"
          ? { deliveredAt: new Date() }
          : {}),
      },
      include: { items: true },
    });
  });
}

/** "TCS 123456" style text for the first tracked line, for alerts. */
export function trackingText(items: Pick<OrderItem, "courier" | "trackingNumber">[]) {
  const line = items.find((i) => i.trackingNumber);
  return line ? [line.courier, line.trackingNumber].filter(Boolean).join(" ") : undefined;
}

export class OrderError extends Error {}
