import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { toClientWalletTxn, toClientWithdrawal } from "@/lib/wallet";

/** The signed-in user's balance, history and withdrawal requests. */
export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const [user, txns, withdrawals, site] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.sub }, select: { walletBalancePkr: true } }),
    prisma.walletTransaction.findMany({
      where: { userId: session.sub },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.withdrawalRequest.findMany({
      where: { userId: session.sub },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { minWithdrawalPkr: true } }),
  ]);
  return jsonOk({
    balancePkr: user?.walletBalancePkr ?? 0,
    minWithdrawalPkr: site?.minWithdrawalPkr ?? 500,
    transactions: txns.map(toClientWalletTxn),
    // The customer sees their own full account number.
    withdrawals: withdrawals.map((w) => toClientWithdrawal(w, { full: true })),
  });
}
