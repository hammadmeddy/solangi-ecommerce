import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { toClientWithdrawal } from "@/lib/wallet";

export async function GET(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const status = new URL(req.url).searchParams.get("status") || "";
  const rows = await prisma.withdrawalRequest.findMany({
    where: ["requested", "paid", "rejected"].includes(status) ? { status } : {},
    include: { user: { select: { name: true, phone: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  // Admin needs the full account number to send the money.
  return jsonOk({ withdrawals: rows.map((w) => toClientWithdrawal(w, { full: true })) });
}
