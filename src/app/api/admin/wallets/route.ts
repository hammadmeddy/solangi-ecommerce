import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";

/** Wallet holders (balance above zero), or anyone matching a search. */
export async function GET(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const q = (new URL(req.url).searchParams.get("q") || "").trim();
  const [users, total, pending] = await Promise.all([
    prisma.user.findMany({
      where: q
        ? { status: { not: "deleted" }, OR: [{ name: { contains: q } }, { phone: { contains: q } }, { email: { contains: q } }] }
        : { walletBalancePkr: { gt: 0 } },
      select: { id: true, name: true, phone: true, email: true, role: true, status: true, walletBalancePkr: true },
      orderBy: { walletBalancePkr: "desc" },
      take: 100,
    }),
    prisma.user.aggregate({ _sum: { walletBalancePkr: true } }),
    prisma.withdrawalRequest.aggregate({ where: { status: "requested" }, _sum: { amountPkr: true }, _count: true }),
  ]);
  return jsonOk({
    users,
    totalBalancePkr: total._sum.walletBalancePkr ?? 0,
    pendingWithdrawals: pending._count,
    pendingWithdrawalPkr: pending._sum.amountPkr ?? 0,
  });
}
