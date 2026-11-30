import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";

export async function GET() {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;
  const site = await prisma.siteSetting.upsert({
    where: { id: "solo" },
    update: {},
    create: { id: "solo" },
  });
  return jsonOk({ settings: toSettings(site) });
}

function toSettings(site: { defaultCommissionPct: number; returnWindowDays: number; minWithdrawalPkr: number }) {
  return {
    defaultCommissionPct: site.defaultCommissionPct,
    returnWindowDays: site.returnWindowDays,
    minWithdrawalPkr: site.minWithdrawalPkr,
  };
}

const bodySchema = z.object({
  defaultCommissionPct: z.number().int().min(0).max(90).optional(),
  returnWindowDays: z.number().int().min(0).max(90).optional(),
  minWithdrawalPkr: z.number().int().min(1).max(1_000_000).optional(),
});

/** Applies to orders placed after the change; existing order lines keep their commission. */
export async function PATCH(req: Request) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Commission must be 0–90%, the return window 0–90 days and the minimum withdrawal at least Rs 1", 400);
  const site = await prisma.siteSetting.upsert({
    where: { id: "solo" },
    update: parsed.data,
    create: { id: "solo", ...parsed.data },
  });
  return jsonOk({ settings: toSettings(site) });
}
