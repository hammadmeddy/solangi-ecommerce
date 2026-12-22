import { prisma } from "@/lib/db";
import { sellerSales } from "@/lib/earnings";
import { pkDay } from "@/lib/print-doc";

/**
 * Seller reports. Order figures go by the day the order was placed; money figures by the day it
 * was delivered, from the same rows as the wallet, so the two always match.
 */

export const GROUPS = ["day", "week", "month", "year"] as const;
export type Group = (typeof GROUPS)[number];
export type ReportFilter = { from: string; to: string; group: Group; productId?: string; categoryId?: string; status?: string; model?: string };

const DAY = 86_400_000;
const start = (day: string) => new Date(`${day}T00:00:00+05:00`);

function bucket(d: Date, group: Group) {
  const day = pkDay(d);
  if (group === "day") return day;
  if (group === "month") return day.slice(0, 7);
  if (group === "year") return day.slice(0, 4);
  const utc = new Date(`${day}T00:00:00Z`);
  return new Date(utc.getTime() - ((utc.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}

/** Empty days and months are part of the picture, so they get a zero. */
function allBuckets(from: string, to: string, group: Group) {
  const out: string[] = [];
  for (let t = start(from).getTime(); t <= start(to).getTime(); t += DAY) {
    const b = bucket(new Date(t), group);
    if (out.at(-1) !== b) out.push(b);
  }
  return out;
}

async function lines(sellerId: string, f: ReportFilter) {
  return prisma.orderItem.findMany({
    where: {
      sellerId,
      ...(f.productId ? { productId: f.productId } : {}),
      ...(f.categoryId ? { product: { categoryId: f.categoryId } } : {}),
      ...(f.model ? { model: f.model } : {}),
      ...(f.status ? { itemStatus: f.status } : {}),
      order: { createdAt: { gte: start(f.from), lt: new Date(start(f.to).getTime() + DAY) } },
    },
    include: {
      order: { select: { id: true, publicId: true, status: true, payment: true, createdAt: true, deliveredAt: true, userId: true, phone: true, addressLabel: true, returns: { select: { status: true } } } },
      product: { select: { views: true, stock: true, category: { select: { name: true } } } },
    },
  });
}

type Line = Awaited<ReturnType<typeof lines>>[number];
const value = (l: Line) => l.qty * l.pricePkr - l.sellerOffPkr;
const live = (l: Line) => l.itemStatus !== "cancelled";
const countOrders = (rows: Line[]) => new Set(rows.map((l) => l.orderId)).size;
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);

function totals(rows: Line[]) {
  const kept = rows.filter(live);
  const orders = countOrders(rows);
  const liveOrders = countOrders(kept);
  const delivered = kept.filter((l) => l.order.status === "delivered");
  const has = (l: Line, ...s: string[]) => l.order.returns.some((r) => s.includes(r.status));
  const salesPkr = kept.reduce((n, l) => n + value(l), 0);
  const days = [...new Map(delivered.filter((l) => l.order.deliveredAt).map((l) => [l.orderId, (l.order.deliveredAt!.getTime() - l.order.createdAt.getTime()) / DAY])).values()];
  return {
    orders,
    salesPkr,
    units: kept.reduce((n, l) => n + l.qty, 0),
    avgOrderPkr: liveOrders ? Math.round(salesPkr / liveOrders) : 0,
    newOrders: countOrders(kept.filter((l) => l.itemStatus === "placed")),
    processing: countOrders(kept.filter((l) => l.itemStatus === "packed" || (l.itemStatus === "shipped" && l.order.status !== "delivered"))),
    delivered: countOrders(delivered),
    cancelled: orders - liveOrders,
    returned: countOrders(delivered.filter((l) => has(l, "requested", "approved", "refunded", "replaced"))),
    refunded: countOrders(delivered.filter((l) => has(l, "refunded"))),
    cancelPct: pct(orders - liveOrders, orders),
    returnPct: pct(countOrders(delivered.filter((l) => has(l, "requested", "approved", "refunded", "replaced"))), countOrders(delivered)),
    avgDeliveryDays: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
  };
}

export async function sellerReport(sellerId: string, f: ReportFilter) {
  const span = Math.round((start(f.to).getTime() - start(f.from).getTime()) / DAY) + 1;
  const before: ReportFilter = { ...f, from: pkDay(new Date(start(f.from).getTime() - span * DAY)), to: pkDay(new Date(start(f.from).getTime() - DAY)) };
  const [rows, earlier, sales, firstOrders] = await Promise.all([
    lines(sellerId, f),
    lines(sellerId, before),
    sellerSales([sellerId]),
    prisma.order.groupBy({ by: ["userId"], where: { userId: { not: null }, status: { not: "cancelled" }, items: { some: { sellerId, itemStatus: { not: "cancelled" } } } }, _min: { createdAt: true }, _count: true }),
  ]);
  const summary = totals(rows);
  const previous = totals(earlier);
  const kept = rows.filter(live);

  const series = new Map(allBuckets(f.from, f.to, f.group).map((b) => [b, { bucket: b, salesPkr: 0, orders: new Set<string>() }]));
  for (const l of kept) {
    const b = series.get(bucket(l.order.createdAt, f.group));
    if (b) {
      b.salesPkr += value(l);
      b.orders.add(l.orderId);
    }
  }

  const groupBy = (key: (l: Line) => string, name: (l: Line) => string) => {
    const map = new Map<string, Line[]>();
    for (const l of rows) map.set(key(l), [...(map.get(key(l)) ?? []), l]);
    return [...map.entries()]
      .map(([id, ls]) => {
        const on = ls.filter(live);
        return {
          id,
          name: name(ls[0]),
          orders: countOrders(on),
          units: on.reduce((n, l) => n + l.qty, 0),
          salesPkr: on.reduce((n, l) => n + value(l), 0),
          commissionPkr: on.reduce((n, l) => n + l.commissionPkr, 0),
          cancelled: countOrders(ls) - countOrders(on),
        };
      })
      .sort((a, b) => b.salesPkr - a.salesPkr);
  };
  const productRows = groupBy((l) => l.productId ?? l.name, (l) => l.name);
  const views = new Map(rows.map((l) => [l.productId ?? l.name, l.product?.views ?? 0]));

  // Money: the wallet's own rows, by delivery day.
  const from = start(f.from);
  const to = new Date(start(f.to).getTime() + DAY);
  const money = sales.filter(
    (s) =>
      s.deliveredAt && s.deliveredAt >= from && s.deliveredAt < to &&
      (!f.productId || s.productId === f.productId) && (!f.categoryId || s.categoryId === f.categoryId) && (!f.model || s.model === f.model),
  );
  const add = (k: "grossPkr" | "commissionPkr" | "refundPkr" | "netPkr") => money.reduce((n, s) => n + s[k], 0);

  // Customers are only counted, never named.
  const buyers = new Set(kept.map((l) => l.order.userId).filter(Boolean));
  const first = new Map(firstOrders.map((o) => [o.userId, o._min.createdAt!]));
  const fresh = [...buyers].filter((b) => (first.get(b) ?? to) >= from).length;
  const cities = new Map<string, Set<string>>();
  for (const l of kept) {
    const parts = l.order.addressLabel.split(",").map((p) => p.trim()).filter(Boolean);
    const city = parts.length >= 2 ? parts[parts.length - 2] : "";
    if (city) cities.set(city, (cities.get(city) ?? new Set()).add(l.orderId));
  }

  const growthPct = previous.salesPkr ? Math.round(((summary.salesPkr - previous.salesPkr) / previous.salesPkr) * 1000) / 10 : null;
  return {
    filter: f,
    before: { from: before.from, to: before.to },
    summary,
    previous,
    growthPct,
    series: [...series.values()].map((b) => ({ bucket: b.bucket, salesPkr: b.salesPkr, orders: b.orders.size })),
    products: productRows.map((p) => ({ ...p, views: views.get(p.id) ?? 0 })),
    categories: groupBy((l) => l.product?.category.name ?? "", (l) => l.product?.category.name ?? ""),
    models: groupBy((l) => l.model ?? "", (l) => l.model ?? ""),
    payments: { cod: countOrders(kept.filter((l) => l.order.payment === "COD")), prepaid: countOrders(kept.filter((l) => l.order.payment !== "COD")) },
    money: { grossPkr: add("grossPkr"), commissionPkr: add("commissionPkr"), refundPkr: add("refundPkr"), netPkr: add("netPkr") },
    customers: {
      total: buyers.size,
      fresh,
      returning: buyers.size - fresh,
      cities: [...cities.entries()].map(([city, o]) => ({ city, orders: o.size })).sort((a, b) => b.orders - a.orders).slice(0, 5),
    },
    /** Which ready-made tips apply, from the figures above */
    insights: [
      ...(growthPct != null && growthPct >= 10 ? ["growing"] : []),
      ...(growthPct != null && growthPct <= -10 ? ["falling"] : []),
      ...(summary.orders >= 5 && summary.cancelPct >= 15 ? ["cancels"] : []),
      ...(summary.delivered >= 5 && summary.returnPct >= 10 ? ["returns"] : []),
      ...(productRows[0] && summary.salesPkr && productRows[0].salesPkr / summary.salesPkr > 0.6 && productRows.length > 1 ? ["one_product"] : []),
      ...(buyers.size >= 5 && fresh === buyers.size ? ["no_repeat"] : []),
    ],
    orders: [...new Map(rows.map((l) => [l.orderId, l])).values()]
      .sort((a, b) => b.order.createdAt.getTime() - a.order.createdAt.getTime())
      .map((l) => {
        const mine = rows.filter((x) => x.orderId === l.orderId);
        const on = mine.filter(live);
        return {
          id: l.order.publicId,
          day: pkDay(l.order.createdAt),
          status: on.length ? (l.order.status === "delivered" ? "delivered" : on[0].itemStatus) : "cancelled",
          payment: l.order.payment,
          units: on.reduce((n, x) => n + x.qty, 0),
          salesPkr: on.reduce((n, x) => n + value(x), 0),
          commissionPkr: on.reduce((n, x) => n + x.commissionPkr, 0),
        };
      }),
  };
}

export type SellerReport = Awaited<ReturnType<typeof sellerReport>>;

/** The filters from the address, or null when the dates don't make sense. */
export function readFilter(url: URL): ReportFilter | null {
  const q = (k: string) => url.searchParams.get(k) || undefined;
  const day = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
  const to = day(q("to")) ?? pkDay(new Date());
  const from = day(q("from")) ?? pkDay(new Date(start(to).getTime() - 29 * DAY));
  const span = (start(to).getTime() - start(from).getTime()) / DAY;
  if (span < 0 || span > 366 * 5) return null;
  const group = q("group");
  return {
    from, to,
    group: (GROUPS as readonly string[]).includes(group ?? "") ? (group as Group) : span <= 45 ? "day" : span <= 180 ? "week" : span <= 1100 ? "month" : "year",
    productId: q("product"), categoryId: q("category"), status: q("status"), model: q("model"),
  };
}
