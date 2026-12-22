import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { acceptHours, SELLER_ORDER_INCLUDE, toSellerOrder } from "@/lib/seller-orders";
import { pkDateTime, printPage, rs } from "@/lib/print-doc";

/** ?type=invoice | slip | label, for the seller's own lines. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  const [row, store] = await Promise.all([
    prisma.order.findFirst({
      where: { publicId: (await ctx.params).id, items: { some: { sellerId } } },
      include: SELLER_ORDER_INCLUDE,
    }),
    prisma.sellerStore.findUniqueOrThrow({ where: { userId: sellerId } }),
  ]);
  if (!row) return jsonError("Order not found", 404);
  const o = toSellerOrder(row, sellerId, await acceptHours());
  if (!o.address) return jsonError("Accept the order first", 409);
  const type = new URL(req.url).searchParams.get("type") ?? "invoice";
  const lines = o.lines.filter((l) => l.itemStatus !== "cancelled");
  const others = row.items.some((i) => i.sellerId !== sellerId && i.itemStatus !== "cancelled");
  // With one seller, the rider collects the order's cash; with more, Solangi settles the shares.
  const collect = row.totalPkr - row.walletPaidPkr;

  if (type === "label" || type === "slip") {
    return printPage({
      title: `${type === "label" ? "Shipping label" : "Packing slip"} ${o.id}`,
      facts: [
        ["Deliver to", o.buyer],
        ["Address", o.address],
        ["Phone", o.phone ?? ""],
        ["From", `${store.name}, ${store.city} · ${store.phone}`],
        ["Parcel", o.parcel],
        ["Courier", [o.courier, o.trackingNumber].filter(Boolean).join(" ")],
        ["Instructions", o.customerNote],
        ["Cash to collect", type === "label" ? (others ? "See the Solangi order (more than one seller)" : rs(collect)) : ""],
      ],
      ...(type === "slip"
        ? { columns: ["Item", "SKU", "Qty", "Packed"], rows: lines.map((l) => [l.name, l.sku || "-", l.qty, "☐"]) }
        : { note: `${lines.reduce((n, l) => n + l.qty, 0)} item(s)` }),
    });
  }
  return printPage({
    title: `Invoice ${o.id}`,
    facts: [
      ["Date", pkDateTime(o.placedTime)],
      ["Seller", `${store.name}, ${store.city} · ${store.phone}`],
      ["Customer", o.buyer],
      ["Address", o.address],
      ["Bill to", row.billingLabel],
      ["Phone", o.phone ?? ""],
      ["Payment", o.payment === "WALLET" ? "Paid from Solangi wallet" : "Cash on delivery"],
      ["Instructions", o.customerNote],
    ],
    columns: ["Item", "SKU", "Qty", "Price", "Amount"],
    numbersFrom: 2,
    rows: lines.map((l) => [l.name, l.sku || "-", l.qty, rs(l.pricePkr), rs(l.qty * l.pricePkr)]),
    totals: [
      ["Items", rs(o.totalPkr)],
      ...(o.offPkr ? ([["Seller coupon", `−${rs(o.offPkr)}`]] as [string, string][]) : []),
      ...(!others && row.discountPkr + row.coinDiscountPkr > o.offPkr
        ? ([["Solangi discount and coins", `−${rs(row.discountPkr + row.coinDiscountPkr - o.offPkr)}`]] as [string, string][])
        : []),
      ["Delivery", rs(0)],
      ["Total", rs(others ? o.totalPkr - o.offPkr : row.totalPkr)],
    ],
    note: others ? "This order has items from other sellers too. This invoice covers this seller's items only." : undefined,
  });
}
