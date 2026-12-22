import type { SiteSetting } from "@prisma/client";
import { z } from "zod";
import { PAYOUT_METHODS } from "@/lib/payout-account";
import { SELLER_FEATURES } from "@/lib/seller-features";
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

function toSettings(site: SiteSetting) {
  return {
    defaultCommissionPct: site.defaultCommissionPct,
    returnWindowDays: site.returnWindowDays,
    minWithdrawalPkr: site.minWithdrawalPkr,
    acceptHours: site.acceptHours,
    sellerMinWithdrawalPkr: site.sellerMinWithdrawalPkr,
    sellerMaxWithdrawalPkr: site.sellerMaxWithdrawalPkr,
    sellerWithdrawalFeePkr: site.sellerWithdrawalFeePkr,
    sellerPayoutMethods: site.sellerPayoutMethods.split(",").filter(Boolean),
    sellerCostsPkr: site.sellerCostsPkr,
    sellerRewardPct: site.sellerRewardPct,
    sellerFeatures: site.sellerFeatures.split(",").filter(Boolean),
    notifyByEmail: site.notifyByEmail,
    supportHours: site.supportHours,
  };
}

export type AdminSiteSettings = ReturnType<typeof toSettings>;

const money = z.number().int().min(0).max(1_000_000_000);
const bodySchema = z.object({
  defaultCommissionPct: z.number().int().min(0).max(90).optional(),
  returnWindowDays: z.number().int().min(0).max(90).optional(),
  minWithdrawalPkr: z.number().int().min(1).max(1_000_000).optional(),
  acceptHours: z.number().int().min(1).max(240).optional(),
  sellerMinWithdrawalPkr: money.optional(),
  sellerMaxWithdrawalPkr: money.optional(),
  sellerWithdrawalFeePkr: money.optional(),
  sellerPayoutMethods: z.array(z.enum(PAYOUT_METHODS)).min(1).optional(),
  sellerCostsPkr: money.optional(),
  sellerRewardPct: z.number().int().min(0).max(100).optional(),
  sellerFeatures: z.array(z.enum(SELLER_FEATURES)).optional(),
  notifyByEmail: z.boolean().optional(),
  supportHours: z.string().trim().max(120).optional(),
});

/** Applies to orders placed after the change; existing order lines keep their commission. */
export async function PATCH(req: Request) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Commission must be 0–90%, the return window 0–90 days, and other amounts whole rupees", 400);
  const { sellerPayoutMethods, sellerFeatures, ...rest } = parsed.data;
  const data = {
    ...rest,
    ...(sellerPayoutMethods ? { sellerPayoutMethods: sellerPayoutMethods.join(",") } : {}),
    ...(sellerFeatures ? { sellerFeatures: sellerFeatures.join(",") } : {}),
  };
  const site = await prisma.siteSetting.upsert({
    where: { id: "solo" },
    update: data,
    create: { id: "solo", ...data },
  });
  return jsonOk({ settings: toSettings(site) });
}
