import type { Payout, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { returnDeadline, returnWindowDays } from "@/lib/order-map";

/**
 * Seller money, always worked out from order lines, adjustments and payouts, so the wallet,
 * the reports and the admin screens can't disagree.
 *
 * open → not delivered yet · held → delivered, but the customer can still return it (or has
 * asked to) · cleared → the seller's to withdraw.
 */

export type SellerSale = {
  lineId: string;
  sellerId: string;
  order: string;
  productId: string | null;
  name: string;
  categoryId: string | null;
  category: string;
  model: string | null;
  qty: number;
  /** Price less the seller's own coupon */
  grossPkr: number;
  commissionPkr: number;
  /** Taken back because the order was refunded (in full or in part) */
  refundPkr: number;
  netPkr: number;
  /** grossPkr less the refunded share: what counts toward the seller's rank */
  keptPkr: number;
  state: "open" | "held" | "cleared";
  placedAt: Date;
  deliveredAt: Date | null;
  clearsAt: Date | null;
  refundedAt: Date | null;
};

type Tx = Prisma.TransactionClient;

/** Every line these sellers are still selling or have sold (cancelled lines are left out). */
export async function sellerSales(sellerIds?: string[], tx: Tx = prisma): Promise<SellerSale[]> {
  const windowDays = await returnWindowDays(tx);
  const lines = await tx.orderItem.findMany({
    where: {
      sellerId: sellerIds ? { in: sellerIds } : { not: null },
      itemStatus: { not: "cancelled" },
      order: { status: { not: "cancelled" } },
    },
    include: {
      order: { include: { returns: true } },
      product: { select: { categoryId: true, category: { select: { name: true } } } },
    },
  });
  const now = new Date();
  return lines.map((l) => {
    const grossPkr = l.qty * l.pricePkr - l.sellerOffPkr;
    const delivered = l.order.status === "delivered";
    const refunded = l.order.returns.find((r) => r.status === "refunded");
    const openReturn = l.order.returns.some((r) => r.status === "requested" || r.status === "approved");
    // A part refund costs each seller the same share of their lines.
    const share = refunded ? (l.order.totalPkr > 0 ? Math.min(1, refunded.refundPkr / l.order.totalPkr) : 1) : 0;
    const earned = grossPkr - l.commissionPkr;
    const refundPkr = Math.round(earned * share);
    const clearsAt = returnDeadline(l.order, windowDays);
    return {
      lineId: l.id,
      sellerId: l.sellerId!,
      order: l.order.publicId,
      productId: l.productId,
      name: l.name,
      categoryId: l.product?.categoryId ?? null,
      category: l.product?.category.name ?? "",
      model: l.model,
      qty: l.qty,
      grossPkr,
      commissionPkr: l.commissionPkr,
      refundPkr,
      netPkr: earned - refundPkr,
      keptPkr: Math.round(grossPkr * (1 - share)),
      state: !delivered ? "open" : openReturn || (!refunded && clearsAt && clearsAt > now) ? "held" : "cleared",
      placedAt: l.order.createdAt,
      deliveredAt: delivered ? (l.order.deliveredAt ?? l.order.updatedAt) : null,
      clearsAt,
      refundedAt: refunded?.updatedAt ?? null,
    };
  });
}

export type SellerBalance = {
  sellerId: string;
  /** Delivered sales */
  grossPkr: number;
  commissionPkr: number;
  /** Taken back for refunded orders */
  refundPkr: number;
  netPkr: number;
  /** Rank rewards and corrections by Solangi */
  adjustPkr: number;
  /** Delivered, waiting for the return window to end */
  heldPkr: number;
  paidPkr: number;
  /** Asked for or being paid */
  pendingPayoutPkr: number;
  /** What can be withdrawn now. Below zero when a refund came after a payout. */
  availablePkr: number;
  /** Lines on their way (money not earned yet) */
  openPkr: number;
};

/** Payouts that hold money back while they are being worked on. */
export const OPEN_PAYOUTS = ["pending", "under_review", "approved", "processing"];

export async function sellerBalances(sellerIds?: string[], tx: Tx = prisma): Promise<Map<string, SellerBalance>> {
  const only = sellerIds ? { sellerId: { in: sellerIds } } : {};
  const sales = await sellerSales(sellerIds, tx);
  const payouts = await tx.payout.findMany({ where: only, select: { sellerId: true, amountPkr: true, status: true } });
  const adjustments = await tx.sellerAdjustment.findMany({ where: only, select: { sellerId: true, amountPkr: true } });

  const map = new Map<string, SellerBalance>();
  const get = (id: string) => {
    let row = map.get(id);
    if (!row) {
      row = {
        sellerId: id, grossPkr: 0, commissionPkr: 0, refundPkr: 0, netPkr: 0, adjustPkr: 0, heldPkr: 0,
        paidPkr: 0, pendingPayoutPkr: 0, availablePkr: 0, openPkr: 0,
      };
      map.set(id, row);
    }
    return row;
  };

  for (const id of sellerIds ?? []) get(id);
  for (const s of sales) {
    const row = get(s.sellerId);
    if (s.state === "open") {
      row.openPkr += s.grossPkr;
      continue;
    }
    row.grossPkr += s.grossPkr;
    row.commissionPkr += s.commissionPkr;
    row.refundPkr += s.refundPkr;
    row.netPkr += s.netPkr;
    if (s.state === "held") row.heldPkr += s.netPkr;
  }
  for (const a of adjustments) get(a.sellerId).adjustPkr += a.amountPkr;
  for (const p of payouts) {
    if (p.status === "paid") get(p.sellerId).paidPkr += p.amountPkr;
    else if (OPEN_PAYOUTS.includes(p.status)) get(p.sellerId).pendingPayoutPkr += p.amountPkr;
  }
  for (const row of map.values()) {
    row.availablePkr = row.netPkr - row.heldPkr + row.adjustPkr - row.paidPkr - row.pendingPayoutPkr;
  }
  return map;
}

export type LedgerRow = {
  /** Unique, and the same every time the statement is made */
  ref: string;
  at: string;
  kind: "sale" | "commission" | "refund" | "adjustment" | "payout" | "payout_returned";
  about: string;
  amountPkr: number;
  /** Everything earned so far less everything paid out (held money included) */
  balancePkr: number;
};

/** The seller's wallet history, oldest first. */
export async function sellerLedger(sellerId: string, sales?: SellerSale[]): Promise<LedgerRow[]> {
  const [lines, payouts, adjustments] = await Promise.all([
    sales ?? sellerSales([sellerId]),
    prisma.payout.findMany({ where: { sellerId } }),
    prisma.sellerAdjustment.findMany({ where: { sellerId } }),
  ]);
  const rows: { ref: string; at: Date; order: number; kind: LedgerRow["kind"]; about: string; amountPkr: number }[] = [];

  const byOrder = new Map<string, SellerSale[]>();
  for (const s of lines) if (s.deliveredAt) byOrder.set(s.order, [...(byOrder.get(s.order) ?? []), s]);
  for (const [order, group] of byOrder) {
    const sum = (f: (s: SellerSale) => number) => group.reduce((n, s) => n + f(s), 0);
    const at = group[0].deliveredAt!;
    rows.push({ ref: `SALE-${order}`, at, order: 0, kind: "sale", about: order, amountPkr: sum((s) => s.grossPkr) });
    const commission = sum((s) => s.commissionPkr);
    if (commission) rows.push({ ref: `COM-${order}`, at, order: 1, kind: "commission", about: order, amountPkr: -commission });
    const refund = sum((s) => s.refundPkr);
    if (refund) rows.push({ ref: `REF-${order}`, at: group[0].refundedAt ?? at, order: 2, kind: "refund", about: order, amountPkr: -refund });
  }
  for (const a of adjustments) {
    rows.push({ ref: `ADJ-${a.id.slice(-8).toUpperCase()}`, at: a.createdAt, order: 3, kind: "adjustment", about: a.note, amountPkr: a.amountPkr });
  }
  for (const p of payouts) {
    const ref = payoutRef(p);
    rows.push({ ref, at: p.createdAt, order: 4, kind: "payout", about: ref, amountPkr: -p.amountPkr });
    if (p.status !== "paid" && !OPEN_PAYOUTS.includes(p.status)) {
      rows.push({ ref: `${ref}-BACK`, at: p.decidedAt ?? p.createdAt, order: 5, kind: "payout_returned", about: ref, amountPkr: p.amountPkr });
    }
  }

  rows.sort((a, b) => a.at.getTime() - b.at.getTime() || a.order - b.order);
  let balancePkr = 0;
  return rows.map(({ order: _order, at, ...r }) => {
    balancePkr += r.amountPkr;
    return { ...r, at: at.toISOString(), balancePkr };
  });
}

/** SW-123456, or a short stand-in for payouts recorded before they had numbers. */
export function payoutRef(p: Pick<Payout, "id" | "publicId">) {
  return p.publicId || `P-${p.id.slice(-6).toUpperCase()}`;
}
