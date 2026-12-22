import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { readFilter, sellerReport } from "@/lib/seller-report";
import { csvFile, pkDateTime, printPage, rs } from "@/lib/print-doc";

/** The same report as a CSV (?what=orders|products|categories|periods) or a printable page. */
export async function GET(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const filter = readFilter(url);
  if (!filter) return jsonError("Choose dates up to 5 years apart, first day first", 400);
  const r = await sellerReport(gate.session.sub, filter);
  if (url.searchParams.get("format") === "csv") {
    const what = url.searchParams.get("what") ?? "orders";
    const name = `solangi-${what}-${filter.from}-${filter.to}.csv`;
    if (what === "products" || what === "categories") {
      return csvFile(name, [
        ["Name", "Orders", "Units", "Sales (PKR)", "Commission (PKR)", "Cancelled orders"],
        ...r[what].map((p) => [p.name, p.orders, p.units, p.salesPkr, p.commissionPkr, p.cancelled]),
      ]);
    }
    if (what === "periods") return csvFile(name, [["Period", "Orders", "Sales (PKR)"], ...r.series.map((s) => [s.bucket, s.orders, s.salesPkr])]);
    return csvFile(name, [
      ["Order", "Date", "Status", "Payment", "Units", "Sales (PKR)", "Commission (PKR)"],
      ...r.orders.map((o) => [o.id, o.day, o.status, o.payment, o.units, o.salesPkr, o.commissionPkr]),
    ]);
  }
  const store = await prisma.sellerStore.findUniqueOrThrow({ where: { id: gate.storeId }, select: { name: true } });
  const s = r.summary;
  return printPage({
    title: "Sales report",
    facts: [
      ["Store", store.name], ["Period", `${filter.from} to ${filter.to}`], ["Made on", pkDateTime(new Date())],
      ["Orders", `${s.orders} (${s.delivered} delivered, ${s.cancelled} cancelled, ${s.returned} returned)`],
      ["Sales", rs(s.salesPkr)], ["Average order", rs(s.avgOrderPkr)],
      ["Delivered sales", rs(r.money.grossPkr)], ["Commission", rs(r.money.commissionPkr)], ["Refunds", rs(r.money.refundPkr)], ["Net earnings", rs(r.money.netPkr)],
    ],
    columns: ["Product", "Orders", "Units", "Sales"],
    numbersFrom: 1,
    rows: r.products.map((p) => [p.name, p.orders, p.units, rs(p.salesPkr)]),
  });
}
