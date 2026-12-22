import type { Order, OrderItem, Prisma, ReturnRequest } from "@prisma/client";
import { prisma } from "@/lib/db";
import { releaseCoupon } from "@/lib/coupons";
import { postWallet } from "@/lib/wallet";
import { postCoins, reverseOrderCoins } from "@/lib/coins";
import { logOrder } from "@/lib/order-events";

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
  const live = o.items.filter((i) => i.itemStatus !== "cancelled");
  const early = o.status === "placed" || o.status === "packed";
  const accepted = live.some((i) => i.sellerId && i.acceptedAt) || o.status !== "placed";
  return {
    id: o.publicId,
    placedAt: o.createdAt.toISOString().slice(0, 10),
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    status: o.status,
    totalPkr: o.totalPkr,
    itemCount: o.itemCount,
    summary: o.summary,
    payment: o.payment,
    addressLabel: o.addressLabel,
    billingLabel: o.billingLabel,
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
    customerNote: o.customerNote,
    /** "" | requested | declined */
    cancelRequest: o.cancelRequest,
    cancelNote: o.cancelNote,
    canCancel: o.status === "placed" && !accepted,
    canAskCancel: early && accepted && !o.cancelRequest && live.every((i) => i.itemStatus !== "shipped"),
    lines: o.items.map((i) => ({
      id: i.id,
      stage: i.stage,
      accepted: Boolean(i.acceptedAt),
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

/**
 * Holds other changes to this order until the transaction ends. A plain UPDATE, so on MySQL
 * the reads after it see everything committed before the lock was taken.
 */
export async function lockOrder(orderId: string, tx: Prisma.TransactionClient) {
  await tx.$executeRaw`UPDATE \`Order\` SET itemCount = itemCount WHERE id = ${orderId}`;
}

/** Puts stock back for the given order lines (lines already cancelled were restocked then). */
export async function restockLines(items: Pick<OrderItem, "productId" | "qty" | "itemStatus">[], tx: Prisma.TransactionClient) {
  for (const item of items) {
    if (!item.productId || item.itemStatus === "cancelled") continue;
    const updated = await tx.product.updateMany({
      where: { id: item.productId },
      data: { stock: { increment: item.qty } },
    });
    if (!updated.count) continue;
    const product = await tx.product.findUniqueOrThrow({ where: { id: item.productId } });
    await tx.product.update({
      where: { id: product.id },
      data: {
        stockLabel: product.stock > 0 ? "In stock" : "Out of stock",
        ...(product.status === "out" && product.stock > 0 ? { status: "active" } : {}),
      },
    });
  }
}

/** Money back for the part of an order that is no longer being bought. */
async function giveBack(tx: Prisma.TransactionClient, order: Order, coins: number, walletPkr: number) {
  if (!order.userId) return;
  if (coins > 0) {
    await postCoins(tx, { userId: order.userId, amount: coins, kind: "redeem_refund", refType: "order", refId: order.publicId });
  }
  if (walletPkr > 0) {
    await postWallet(tx, { userId: order.userId, amountPkr: walletPkr, kind: "order_refund", refType: "order", refId: order.publicId });
  }
}

/**
 * Cancels some lines of an order. When nothing is left the whole order is cancelled;
 * otherwise the total shrinks, discounts are worked out again for what is left, and
 * coins and wallet money that are no longer needed go back to the customer.
 * Call lockOrder first. Returns true when the whole order was cancelled.
 */
export async function cancelLines(orderId: string, lineIds: string[], tx: Prisma.TransactionClient) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  if (order.status === "cancelled" || order.status === "delivered") {
    throw new OrderError(`This order is already ${order.status}`);
  }
  const live = order.items.filter((i) => i.itemStatus !== "cancelled");
  const gone = live.filter((i) => lineIds.includes(i.id));
  const left = live.filter((i) => !lineIds.includes(i.id));
  if (gone.length === 0) throw new OrderError("These items are already cancelled");

  await restockLines(gone, tx);
  await tx.orderItem.updateMany({
    where: { id: { in: gone.map((i) => i.id) } },
    data: { itemStatus: "cancelled", stage: "" },
  });
  for (const i of gone) {
    if (i.campaignId) {
      await tx.sellerCampaign.updateMany({ where: { id: i.campaignId, unitsSold: { gte: i.qty } }, data: { unitsSold: { decrement: i.qty } } });
    }
  }

  if (left.length === 0) {
    await releaseCoupon(order.couponCode, tx);
    await reverseOrderCoins(tx, orderId);
    await giveBack(tx, order, order.coinsRedeemed, order.walletPaidPkr);
    await tx.order.update({ where: { id: orderId }, data: { status: "cancelled", cancelRequest: "" } });
    return true;
  }

  const sum = (rows: OrderItem[]) => rows.reduce((n, i) => n + i.qty * i.pricePkr, 0);
  const before = sum(live);
  const after = sum(left);
  // A seller's coupon belongs to that seller's lines; Solangi's is shared across all of them.
  const sellerCoupon = live.some((i) => i.sellerOffPkr > 0);
  const discountPkr = sellerCoupon
    ? left.reduce((n, i) => n + i.sellerOffPkr, 0)
    : Math.floor((order.discountPkr * after) / Math.max(1, before));
  const coinDiscountPkr = Math.floor((order.coinDiscountPkr * after) / Math.max(1, before));
  const coinsRedeemed = order.coinDiscountPkr
    ? Math.ceil((order.coinsRedeemed * coinDiscountPkr) / order.coinDiscountPkr)
    : 0;
  const totalPkr = after - discountPkr - coinDiscountPkr;
  const walletPaidPkr = Math.min(order.walletPaidPkr, totalPkr);
  await giveBack(tx, order, order.coinsRedeemed - coinsRedeemed, order.walletPaidPkr - walletPaidPkr);
  await tx.order.update({
    where: { id: orderId },
    data: {
      totalPkr,
      discountPkr,
      coinDiscountPkr,
      coinsRedeemed,
      walletPaidPkr,
      payment: walletPaidPkr > 0 && walletPaidPkr === totalPkr ? "WALLET" : "COD",
      itemCount: left.reduce((n, i) => n + i.qty, 0),
      summary: left.map((i) => `${i.name} × ${i.qty}`).join(" · ").slice(0, 180),
    },
  });
  return false;
}

/**
 * Changes an order's status, keeping line statuses and stock in step.
 * Cancelling restocks; un-cancelling is not allowed (stock may be gone).
 */
export async function setOrderStatus(
  orderId: string,
  status: string,
  by: { role: "admin" | "customer" | "seller"; id: string; note?: string },
) {
  return prisma.$transaction(async (tx) => {
    await lockOrder(orderId, tx);
    const existing = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    if (existing.status === status) throw new OrderError(`This order is already ${status}`);
    if (existing.status === "cancelled") throw new OrderError("A cancelled order cannot be reopened");
    if (status === "cancelled") {
      if (existing.status === "delivered") {
        // A late cancel by the admin: treated as open again so the money goes back.
        await tx.order.update({ where: { id: orderId }, data: { status: "shipped" } });
      }
      await cancelLines(orderId, existing.items.map((i) => i.id), tx);
    } else {
      // Delivered applies to every line still being bought. Earlier steps only pull lines
      // forward, so a seller who already shipped is not moved back.
      const steps = ["placed", "packed", "shipped", "delivered"];
      const now = new Date();
      await tx.orderItem.updateMany({ where: { orderId, acceptedAt: null }, data: { acceptedAt: now } });
      await tx.orderItem.updateMany({
        where: { orderId, itemStatus: { in: steps.slice(0, Math.max(0, steps.indexOf(status))) } },
        data: { itemStatus: status, stage: "" },
      });
      await tx.order.update({
        where: { id: orderId },
        data: { status, ...(status === "delivered" ? { deliveredAt: now, cancelRequest: "" } : {}) },
      });
    }
    if (status !== "placed") {
      await logOrder({ orderId, action: status as "packed", actorRole: by.role, actorId: by.id, note: by.note }, tx);
    }
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  });
}

/** "TCS 123456" style text for the first tracked line, for alerts. */
export function trackingText(items: Pick<OrderItem, "courier" | "trackingNumber">[]) {
  const line = items.find((i) => i.trackingNumber);
  return line ? [line.courier, line.trackingNumber].filter(Boolean).join(" ") : undefined;
}

export class OrderError extends Error {}
