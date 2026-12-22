import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { sellerBalances } from "@/lib/earnings";
import { lockSeller, newPayoutNumber, PayoutError, toClientAccount, toClientPayout } from "@/lib/seller-payouts";
import { logSeller } from "@/lib/seller-business";

/** Balances for every seller, the payout ledger and the accounts waiting to be checked. */
export async function GET() {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;

  const [stores, payouts, accounts] = await Promise.all([
    prisma.sellerStore.findMany({
      where: { status: { in: ["approved", "suspended"] } },
      select: { userId: true, name: true, phone: true },
      orderBy: { name: "asc" },
    }),
    prisma.payout.findMany({
      orderBy: { createdAt: "desc" },
      take: 300,
      include: { seller: { select: { name: true, store: { select: { name: true } } } } },
    }),
    prisma.payoutAccount.findMany({
      orderBy: { createdAt: "desc" },
      include: { user: { select: { name: true, phone: true, store: { select: { name: true } } } } },
    }),
  ]);
  const balances = await sellerBalances(stores.map((s) => s.userId));

  return jsonOk({
    sellers: stores.map((s) => ({ ...s, balance: balances.get(s.userId) })),
    payouts: payouts.map((p) => ({
      ...toClientPayout(p, { full: true }),
      sellerId: p.sellerId,
      storeName: p.seller.store?.name ?? p.seller.name,
    })),
    accounts: accounts.map((a) => ({
      ...toClientAccount(a, { full: true }),
      sellerId: a.userId,
      ownerName: a.user.name,
      phone: a.user.phone,
      storeName: a.user.store?.name ?? a.user.name,
    })),
  });
}

const createSchema = z.object({
  sellerId: z.string().min(1),
  amountPkr: z.number().int().positive(),
  periodLabel: z.string().max(60).optional(),
  note: z.string().max(180).optional(),
});

/** Records a payout the admin starts (pending). It cannot exceed the seller's available balance. */
export async function POST(req: Request) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check the payout amount", 400);
  const { sellerId, amountPkr, periodLabel, note } = parsed.data;

  try {
    const payout = await prisma.$transaction(async (tx) => {
      await lockSeller(sellerId, tx);
      const balance = (await sellerBalances([sellerId], tx)).get(sellerId);
      if (!balance || amountPkr > balance.availablePkr) {
        throw new PayoutError("Amount is more than the seller's available balance");
      }
      const account = await tx.payoutAccount.findFirst({
        where: { userId: sellerId, status: "verified" },
        orderBy: { isDefault: "desc" },
      });
      const row = await tx.payout.create({
        data: {
          publicId: await newPayoutNumber(tx),
          sellerId,
          amountPkr,
          periodLabel: periodLabel?.trim() ?? "",
          note: note?.trim() ?? "",
          ...(account
            ? { method: account.method, accountTitle: account.accountTitle, accountNumber: account.accountNumber, bankName: account.bankName }
            : {}),
        },
      });
      await logSeller(tx, { userId: sellerId, scope: "payout", refKey: row.id, action: "pending", byAdmin: true });
      return row;
    });
    return jsonOk({ payout: toClientPayout(payout, { full: true }) }, { status: 201 });
  } catch (err) {
    if (err instanceof PayoutError) return jsonError(err.message, 409);
    throw err;
  }
}
