import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { liveModels } from "@/lib/seller-business";
import type { ModelId } from "@/lib/marketplace";

/**
 * The commission this seller pays per marketplace model and category. The same order of
 * rules as commissionPctFor: own rate, model + category, model, category, site default.
 */
export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const [store, site, categories, rules, live] = await Promise.all([
    prisma.sellerStore.findUnique({ where: { userId: gate.session.sub }, select: { commissionPct: true } }),
    prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { defaultCommissionPct: true } }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, commissionPct: true },
    }),
    prisma.modelCommission.findMany(),
    liveModels(gate.session.sub),
  ]);
  const fallback = site?.defaultCommissionPct ?? 10;
  const ruleFor = (model: ModelId, categoryId: string) =>
    rules.find((r) => r.model === model && r.categoryId === categoryId)?.commissionPct ??
    rules.find((r) => r.model === model && r.categoryId === "")?.commissionPct;
  const models: ModelId[] = live.length ? live : ["b2c"];
  return jsonOk({
    ownRate: store?.commissionPct ?? null,
    models: models.map((model) => ({
      model,
      rates: categories.map((c) => ({
        id: c.id,
        name: c.name,
        commissionPct: store?.commissionPct ?? ruleFor(model, c.id) ?? c.commissionPct ?? fallback,
      })),
    })),
  });
}
