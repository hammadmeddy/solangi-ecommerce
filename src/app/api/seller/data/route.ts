import { prisma } from "@/lib/db";
import { requireApprovedSeller } from "@/lib/api-auth";
import { sellerLedger } from "@/lib/earnings";
import { toClientAccount, toClientPayout } from "@/lib/seller-payouts";

/** A copy of what Solangi keeps about the seller. Customers' details are left out. */
export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const id = gate.session.sub;
  const [user, store, types, models, listings, sales, ledger, accounts, payouts, history] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id }, select: { name: true, phone: true, email: true, city: true, locale: true, createdAt: true } }),
    prisma.sellerStore.findUniqueOrThrow({ where: { userId: id } }),
    prisma.sellerType.findMany({ where: { userId: id }, select: { type: true, status: true, profile: true, submittedAt: true } }),
    prisma.sellerModel.findMany({ where: { userId: id }, select: { model: true, status: true } }),
    prisma.product.findMany({ where: { sellerId: id }, select: { id: true, name: true, sku: true, pricePkr: true, stock: true, status: true, description: true, createdAt: true } }),
    prisma.orderItem.findMany({ where: { sellerId: id }, select: { name: true, qty: true, pricePkr: true, commissionPkr: true, itemStatus: true, order: { select: { publicId: true, createdAt: true } } } }),
    sellerLedger(id),
    prisma.payoutAccount.findMany({ where: { userId: id } }),
    prisma.payout.findMany({ where: { sellerId: id } }),
    prisma.sellerHistory.findMany({ where: { userId: id }, select: { scope: true, action: true, note: true, byAdmin: true, createdAt: true } }),
  ]);
  const { id: _id, userId: _userId, payoutSeq: _seq, ...storeData } = store;
  return new Response(
    JSON.stringify(
      {
        madeAt: new Date(), account: user, store: storeData, types, models, listings, sales, wallet: ledger,
        payoutAccounts: accounts.map((a) => toClientAccount(a)), payouts: payouts.map((p) => toClientPayout(p)), history,
      },
      null,
      2,
    ),
    {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": 'attachment; filename="solangi-seller-data.json"',
        "cache-control": "private, no-store",
      },
    },
  );
}
