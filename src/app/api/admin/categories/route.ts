import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";

async function list() {
  const [categories, site] = await Promise.all([
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, commissionPct: true, _count: { select: { products: true } } },
    }),
    prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { defaultCommissionPct: true } }),
  ]);
  return {
    defaultCommissionPct: site?.defaultCommissionPct ?? 10,
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      commissionPct: c.commissionPct,
      products: c._count.products,
    })),
  };
}

export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  return jsonOk(await list());
}

const patchSchema = z.object({
  rates: z
    .array(
      z.object({
        id: z.string().min(1),
        /** null = use the site default */
        commissionPct: z.number().int().min(0).max(90).nullable(),
      }),
    )
    .min(1)
    .max(100),
});

/** Commission % per category. Applies to orders placed after the change. */
export async function PATCH(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Each rate must be 0–90%, or blank for the default", 400);
  await prisma.$transaction(
    parsed.data.rates.map((r) =>
      prisma.category.updateMany({ where: { id: r.id }, data: { commissionPct: r.commissionPct } }),
    ),
  );
  return jsonOk(await list());
}
