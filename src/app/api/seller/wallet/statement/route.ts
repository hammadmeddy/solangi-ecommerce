import { prisma } from "@/lib/db";
import { requireApprovedSeller } from "@/lib/api-auth";
import { sellerLedger } from "@/lib/earnings";
import { csvFile, dayRange, pkDateTime, printPage, rs } from "@/lib/print-doc";

const KINDS: Record<string, string> = {
  sale: "Sale", commission: "Commission", refund: "Refund", adjustment: "Added by Solangi",
  payout: "Withdrawal", payout_returned: "Withdrawal returned",
};

/** ?from=&to=&format=csv|print. Opening and closing balances match the wallet. */
export async function GET(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const { from, to, start, end } = dayRange(url);
  const all = await sellerLedger(gate.session.sub);
  const rows = all.filter((r) => (!start || new Date(r.at) >= start) && (!end || new Date(r.at) < end));
  const opening = rows.length ? rows[0].balancePkr - rows[0].amountPkr : (all.filter((r) => start && new Date(r.at) < start).at(-1)?.balancePkr ?? 0);
  const closing = rows.at(-1)?.balancePkr ?? opening;
  if (url.searchParams.get("format") === "csv") {
    return csvFile(`solangi-statement-${from ?? "start"}-${to ?? "today"}.csv`, [
      ["Reference", "Date (PKT)", "Type", "About", "Amount (PKR)", "Balance (PKR)"],
      ...rows.map((r) => [r.ref, pkDateTime(r.at), KINDS[r.kind], r.about, r.amountPkr, r.balancePkr]),
    ]);
  }
  const store = await prisma.sellerStore.findUniqueOrThrow({ where: { id: gate.storeId }, select: { name: true } });
  return printPage({
    title: "Seller statement",
    facts: [["Store", store.name], ["Period", `${from ?? "Start"} to ${to ?? "today"}`], ["Made on", pkDateTime(new Date())]],
    columns: ["Reference", "Date (PKT)", "Type", "Amount", "Balance"],
    numbersFrom: 3,
    rows: rows.map((r) => [r.ref, pkDateTime(r.at), KINDS[r.kind], rs(r.amountPkr), rs(r.balancePkr)]),
    totals: [["Opening balance", rs(opening)], ["Closing balance", rs(closing)]],
    note: "The balance includes money still held until the return time ends.",
  });
}
