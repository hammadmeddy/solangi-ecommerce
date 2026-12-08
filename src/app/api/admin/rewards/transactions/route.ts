import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";

const KINDS = ["earned", "reversed", "redeemed", "redeem_refund", "referral", "admin_credit", "admin_debit", "withdrawal", "withdrawal_reversal"];

/** All customers' SBI Coin transactions, newest first; filter by kind or customer. */
export async function GET(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") || "";
  const q = (url.searchParams.get("q") || "").trim();
  const rows = await prisma.coinTransaction.findMany({
    where: {
      ...(KINDS.includes(kind) ? { kind } : {}),
      ...(q
        ? { OR: [{ refId: { contains: q } }, { user: { OR: [{ name: { contains: q } }, { phone: { contains: q } }] } }] }
        : {}),
    },
    include: { user: { select: { id: true, name: true, phone: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  return jsonOk({
    transactions: rows.map((t) => ({
      id: t.id,
      amount: t.amount,
      balanceAfter: t.balanceAfter,
      kind: t.kind,
      note: t.note,
      refType: t.refType,
      refId: t.refId,
      createdAt: t.createdAt.toISOString(),
      customer: { id: t.user.id, name: t.user.name, phone: t.user.phone },
    })),
  });
}
