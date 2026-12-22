import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { MODELS } from "@/lib/marketplace";

async function list() {
  const [rules, site] = await Promise.all([
    prisma.modelCommission.findMany({ select: { model: true, categoryId: true, commissionPct: true } }),
    prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { defaultCommissionPct: true } }),
  ]);
  return { rules, defaultCommissionPct: site?.defaultCommissionPct ?? 10 };
}

export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  return jsonOk(await list());
}

const bodySchema = z.object({
  /** "" = every category */
  categoryId: z.string().max(40),
  /** null = remove the rate */
  rates: z.record(z.enum(MODELS), z.number().int().min(0).max(90).nullable()),
});

/** Commission % per marketplace model, for all categories or one. Applies to new orders. */
export async function PATCH(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Each rate must be 0–90%, or blank", 400);
  const { categoryId, rates } = parsed.data;
  if (categoryId && !(await prisma.category.findUnique({ where: { id: categoryId } }))) {
    return jsonError("Unknown category", 400);
  }
  await prisma.$transaction(
    MODELS.map((model) => {
      const commissionPct = rates[model];
      return commissionPct == null
        ? prisma.modelCommission.deleteMany({ where: { model, categoryId } })
        : prisma.modelCommission.upsert({
            where: { model_categoryId: { model, categoryId } },
            create: { model, categoryId, commissionPct },
            update: { commissionPct },
          });
    }),
  );
  return jsonOk(await list());
}
