import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";

/** Customers by lifetime coins (top earners first), or a search. */
export async function GET(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim();
  const level = Number(url.searchParams.get("level") || "");
  const members = await prisma.user.findMany({
    where: {
      status: { not: "deleted" },
      ...(q ? { OR: [{ name: { contains: q } }, { phone: { contains: q } }, { email: { contains: q } }] } : { coinsEarnedTotal: { gt: 0 } }),
      ...(Number.isInteger(level) && level >= 0 && url.searchParams.has("level") ? { rankLevel: level } : {}),
    },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      coinBalance: true,
      coinsEarnedTotal: true,
      rankLevel: true,
      referralCode: true,
      _count: { select: { coinTxns: true } },
    },
    orderBy: [{ coinsEarnedTotal: "desc" }, { name: "asc" }],
    take: 100,
  });
  return jsonOk({ members });
}
