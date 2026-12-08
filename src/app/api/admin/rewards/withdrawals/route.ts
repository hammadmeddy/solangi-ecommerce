import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { COIN_WITHDRAWAL_STATUSES, toClientCoinWithdrawal } from "@/lib/coin-withdrawals";

export async function GET(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const status = new URL(req.url).searchParams.get("status") || "";
  const rows = await prisma.coinWithdrawal.findMany({
    where: (COIN_WITHDRAWAL_STATUSES as readonly string[]).includes(status) ? { status } : {},
    include: { user: { select: { id: true, name: true, phone: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  // Full account details: the admin needs them to send the money.
  return jsonOk({ withdrawals: rows.map((w) => toClientCoinWithdrawal(w, { full: true })) });
}
