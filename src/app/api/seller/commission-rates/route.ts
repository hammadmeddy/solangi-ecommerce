import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";

/** The commission this seller pays in each category (their own rate wins if the admin set one). */
export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const [store, site, categories] = await Promise.all([
    prisma.sellerStore.findUnique({ where: { userId: gate.session.sub }, select: { commissionPct: true } }),
    prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { defaultCommissionPct: true } }),
    prisma.category.findMany({
      where: { hrefKind: "category" },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, commissionPct: true },
    }),
  ]);
  const fallback = site?.defaultCommissionPct ?? 10;
  return jsonOk({
    ownRate: store?.commissionPct ?? null,
    rates: categories.map((c) => ({
      id: c.id,
      name: c.name,
      commissionPct: store?.commissionPct ?? c.commissionPct ?? fallback,
    })),
  });
}
