import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { sellerBalances, sellerLedger, sellerSales } from "@/lib/earnings";
import { payoutRules, toClientAccount, toClientPayout } from "@/lib/seller-payouts";
import { returnWindowDays } from "@/lib/order-map";

/** Everything on the seller's wallet page. Read only: money only moves through orders and payouts. */
export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const id = gate.session.sub;
  const [balances, sales, accounts, payouts, rules, holdDays] = await Promise.all([
    sellerBalances([id]),
    sellerSales([id]),
    prisma.payoutAccount.findMany({ where: { userId: id }, orderBy: { createdAt: "asc" } }),
    prisma.payout.findMany({ where: { sellerId: id }, orderBy: { createdAt: "desc" }, take: 300 }),
    payoutRules(),
    returnWindowDays(),
  ]);
  const ledger = await sellerLedger(id, sales);
  return jsonOk({
    balance: balances.get(id)!,
    holdDays,
    rules,
    accounts: accounts.map((a) => toClientAccount(a)),
    payouts: payouts.map((p) => toClientPayout(p)),
    ledger: ledger.reverse().slice(0, 1000),
    sales: sales
      .filter((s) => s.deliveredAt)
      .sort((a, b) => b.deliveredAt!.getTime() - a.deliveredAt!.getTime())
      .slice(0, 1000)
      .map((s) => ({
        lineId: s.lineId,
        order: s.order,
        name: s.name,
        category: s.category,
        qty: s.qty,
        grossPkr: s.grossPkr,
        commissionPkr: s.commissionPkr,
        refundPkr: s.refundPkr,
        netPkr: s.netPkr,
        state: s.state,
        deliveredAt: s.deliveredAt!.toISOString(),
        clearsAt: s.clearsAt?.toISOString() ?? null,
      })),
  });
}
