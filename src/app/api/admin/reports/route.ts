import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";

// Days are Pakistan days (UTC+5), so "today" matches the shop's calendar.
const PK_OFFSET = "+05:00";
const DAY_MS = 86_400_000;

function pkDate(d: Date) {
  return new Date(d.getTime() + 5 * 3_600_000).toISOString().slice(0, 10);
}

function parseRange(url: URL) {
  const isDay = (v: string | null) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
  const today = pkDate(new Date());
  const to = isDay(url.searchParams.get("to")) ? url.searchParams.get("to")! : today;
  const fromDefault = pkDate(new Date(new Date(`${to}T00:00:00${PK_OFFSET}`).getTime() - 29 * DAY_MS));
  const from = isDay(url.searchParams.get("from")) ? url.searchParams.get("from")! : fromDefault;
  const start = new Date(`${from}T00:00:00${PK_OFFSET}`);
  const end = new Date(new Date(`${to}T00:00:00${PK_OFFSET}`).getTime() + DAY_MS);
  return { from, to, start, end };
}

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  // Quote everything, and stop spreadsheet apps treating text as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const { from, to, start, end } = parseRange(url);
  if (start >= end) return jsonError("The start date must be before the end date", 400);
  const inRange = { gte: start, lt: end };

  if (url.searchParams.get("format") === "csv") {
    const orders = await prisma.order.findMany({
      where: { createdAt: inRange },
      orderBy: { createdAt: "asc" },
      take: 20_000,
    });
    const header = ["Order", "Date", "Customer", "Phone", "Status", "Items", "Summary", "Discount PKR", "Coupon", "Coins used", "Coin discount PKR", "Total PKR", "Paid from wallet PKR", "Payment"];
    const rows = orders.map((o) => [
      o.publicId,
      o.createdAt.toISOString(),
      o.customerName,
      o.phone,
      o.status,
      o.itemCount,
      o.summary,
      o.discountPkr,
      o.couponCode,
      o.coinsRedeemed,
      o.coinDiscountPkr,
      o.totalPkr,
      o.walletPaidPkr,
      o.payment,
    ]);
    const body = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    return new Response("﻿" + body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="solangi-orders-${from}-to-${to}.csv"`,
      },
    });
  }

  const live = { createdAt: inRange, status: { not: "cancelled" } };
  const [walletTotals, withdrawalsPaid, walletSpent, coinsAwarded, coinsSpent, rewardsPaid] = await Promise.all([
    prisma.user.aggregate({ _sum: { walletBalancePkr: true } }),
    prisma.withdrawalRequest.aggregate({
      where: { status: "paid", processedAt: inRange },
      _sum: { amountPkr: true },
      _count: true,
    }),
    prisma.order.aggregate({ where: { ...{ createdAt: inRange }, status: { not: "cancelled" } }, _sum: { walletPaidPkr: true } }),
    prisma.coinTransaction.aggregate({ where: { kind: { in: ["earned", "referral"] }, createdAt: inRange }, _sum: { amount: true } }),
    prisma.order.aggregate({ where: { createdAt: inRange, status: { not: "cancelled" } }, _sum: { coinDiscountPkr: true } }),
    prisma.rewardGrant.aggregate({
      where: { decidedAt: inRange, status: { in: ["approved", "completed"] } },
      _sum: { amountPkr: true },
      _count: true,
    }),
  ]);
  const [orders, cancelled, delivered, commission, refunds, newCustomers, topLines, topBuyers] =
    await Promise.all([
      prisma.order.findMany({
        where: live,
        select: { createdAt: true, totalPkr: true, discountPkr: true, userId: true },
      }),
      prisma.order.count({ where: { createdAt: inRange, status: "cancelled" } }),
      prisma.order.aggregate({
        where: { createdAt: inRange, status: "delivered" },
        _sum: { totalPkr: true },
        _count: true,
      }),
      prisma.orderItem.aggregate({
        where: { itemStatus: { not: "cancelled" }, order: { createdAt: inRange, status: "delivered" } },
        _sum: { commissionPkr: true },
      }),
      prisma.returnRequest.aggregate({
        where: { status: "refunded", updatedAt: inRange },
        _sum: { refundPkr: true },
        _count: true,
      }),
      prisma.user.count({ where: { role: "customer", createdAt: inRange } }),
      prisma.orderItem.groupBy({
        by: ["productId", "name"],
        where: { order: live, itemStatus: { not: "cancelled" } },
        _sum: { qty: true },
        orderBy: { _sum: { qty: "desc" } },
        take: 10,
      }),
      prisma.order.groupBy({
        by: ["userId"],
        where: { ...live, userId: { not: null } },
        _sum: { totalPkr: true },
        _count: true,
        orderBy: { _sum: { totalPkr: "desc" } },
        take: 10,
      }),
    ]);

  // Revenue per product needs price × qty, which groupBy can't multiply.
  const lineRevenue = await prisma.orderItem.findMany({
    where: { order: live, itemStatus: { not: "cancelled" }, productId: { in: topLines.map((l) => l.productId).filter((x): x is string => !!x) } },
    select: { productId: true, qty: true, pricePkr: true },
  });
  const revenueBy = new Map<string, number>();
  for (const l of lineRevenue) {
    revenueBy.set(l.productId!, (revenueBy.get(l.productId!) ?? 0) + l.qty * l.pricePkr);
  }

  const buyers = await prisma.user.findMany({
    where: { id: { in: topBuyers.map((b) => b.userId!).filter(Boolean) } },
    select: { id: true, name: true, phone: true },
  });
  const buyerBy = new Map(buyers.map((b) => [b.id, b]));

  const byDay = new Map<string, { orders: number; grossPkr: number }>();
  for (let t = start.getTime(); t < end.getTime(); t += DAY_MS) {
    byDay.set(pkDate(new Date(t)), { orders: 0, grossPkr: 0 });
  }
  for (const o of orders) {
    const row = byDay.get(pkDate(o.createdAt));
    if (row) {
      row.orders += 1;
      row.grossPkr += o.totalPkr;
    }
  }

  const grossPkr = orders.reduce((s, o) => s + o.totalPkr, 0);
  return jsonOk({
    range: { from, to },
    summary: {
      orders: orders.length,
      cancelled,
      grossPkr,
      avgOrderPkr: orders.length ? Math.round(grossPkr / orders.length) : 0,
      discountPkr: orders.reduce((s, o) => s + o.discountPkr, 0),
      deliveredOrders: delivered._count,
      deliveredPkr: delivered._sum.totalPkr ?? 0,
      commissionPkr: commission._sum.commissionPkr ?? 0,
      refunds: refunds._count,
      refundsPkr: refunds._sum.refundPkr ?? 0,
      newCustomers,
      buyingCustomers: new Set(orders.map((o) => o.userId).filter(Boolean)).size,
      walletPaidPkr: walletSpent._sum.walletPaidPkr ?? 0,
      withdrawalsPaid: withdrawalsPaid._count,
      withdrawalsPaidPkr: withdrawalsPaid._sum.amountPkr ?? 0,
      /** All wallet balances right now (money Solangi owes customers) */
      walletBalancesPkr: walletTotals._sum.walletBalancePkr ?? 0,
      coinsAwarded: coinsAwarded._sum.amount ?? 0,
      coinDiscountPkr: coinsSpent._sum.coinDiscountPkr ?? 0,
      rankRewards: rewardsPaid._count,
      rankRewardsPkr: rewardsPaid._sum.amountPkr ?? 0,
    },
    byDay: [...byDay.entries()].map(([date, v]) => ({ date, ...v })),
    topProducts: topLines.map((l) => ({
      productId: l.productId,
      name: l.name,
      qty: l._sum.qty ?? 0,
      revenuePkr: l.productId ? (revenueBy.get(l.productId) ?? 0) : 0,
    })),
    topCustomers: topBuyers.map((b) => ({
      name: buyerBy.get(b.userId!)?.name ?? "—",
      // Deleted accounts keep an internal placeholder instead of a phone number.
      phone: buyerBy.get(b.userId!)?.phone?.startsWith("deleted-") ? "" : (buyerBy.get(b.userId!)?.phone ?? ""),
      orders: b._count,
      spentPkr: b._sum.totalPkr ?? 0,
    })),
  });
}
