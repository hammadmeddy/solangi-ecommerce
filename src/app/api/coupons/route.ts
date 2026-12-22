import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";

/** Coupons the admin chose to show customers, with how many uses this customer has left. */
export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in to see your coupons", 401);
  const now = new Date();
  const rows = await prisma.coupon.findMany({
    where: {
      active: true,
      suspended: false,
      showToCustomers: true,
      OR: [{ startsAt: null }, { startsAt: { lte: now } }],
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
    },
    orderBy: [{ expiresAt: "asc" }, { createdAt: "desc" }],
    take: 50,
  });
  const open = rows.filter((c) => c.usageLimit == null || c.usedCount < c.usageLimit);
  const used = open.length
    ? await prisma.order.groupBy({
        by: ["couponCode"],
        where: { userId: session.sub, couponCode: { in: open.map((c) => c.code) }, status: { not: "cancelled" } },
        _count: { _all: true },
      })
    : [];
  const stores = await prisma.sellerStore.findMany({
    where: { userId: { in: open.map((c) => c.sellerId).filter((x): x is string => Boolean(x)) } },
    select: { userId: true, name: true },
  });
  const storeOf = new Map(stores.map((x) => [x.userId, x.name]));
  const usedBy = new Map(used.map((u) => [u.couponCode, u._count._all]));
  return jsonOk({
    coupons: open.map((c) => {
      const left = Math.max(0, c.perUserLimit - (usedBy.get(c.code) ?? 0));
      return {
        code: c.code,
        kind: c.kind,
        value: c.value,
        minOrderPkr: c.minOrderPkr,
        maxDiscountPkr: c.maxDiscountPkr,
        expiresAt: c.expiresAt?.toISOString() ?? null,
        description: c.description,
        usesLeft: left,
        /** Only for this seller's products (null = whole shop) */
        store: c.sellerId ? (storeOf.get(c.sellerId) ?? null) : null,
      };
    }),
  });
}
