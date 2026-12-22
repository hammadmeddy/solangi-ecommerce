import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { sellerPrefs } from "@/lib/seller-prefs";
import { sellerFeatures } from "@/lib/seller-features";
import { isAway } from "@/lib/seller-settings";
import { logSeller } from "@/lib/seller-business";
import { OPEN_PAYOUTS, sellerBalances } from "@/lib/earnings";

async function view(sellerId: string) {
  const [store, site, openOrders, openPayouts, balance] = await Promise.all([
    prisma.sellerStore.findUniqueOrThrow({ where: { userId: sellerId } }),
    prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { sellerFeatures: true, supportHours: true } }),
    prisma.order.count({ where: { status: { in: ["placed", "packed", "shipped"] }, items: { some: { sellerId, itemStatus: { not: "cancelled" } } } } }),
    prisma.payout.count({ where: { sellerId, status: { in: OPEN_PAYOUTS } } }),
    sellerBalances([sellerId]).then((m) => m.get(sellerId)!),
  ]);
  return {
    vacation: isAway(store),
    vacationNote: store.vacationNote,
    vacationUntil: store.vacationUntil?.toISOString() ?? null,
    showCity: store.showCity,
    showPhone: store.showPhone,
    prefs: sellerPrefs(store.prefs),
    features: sellerFeatures(site?.sellerFeatures),
    supportHours: site?.supportHours ?? "",
    /** What has to be settled before the store can close */
    closing: { openOrders, openPayouts, moneyPkr: balance.availablePkr + balance.heldPkr },
  };
}

export type SellerSettingsView = Awaited<ReturnType<typeof view>>;

export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  return jsonOk({ settings: await view(gate.session.sub) });
}

const schema = z.object({
  vacation: z.boolean().optional(),
  vacationNote: z.string().trim().max(180).optional(),
  vacationUntil: z.iso.datetime().nullable().optional(),
  showCity: z.boolean().optional(),
  showPhone: z.boolean().optional(),
  prefs: z
    .object({ emailOrders: z.boolean(), emailMoney: z.boolean(), emailOther: z.boolean(), ordersTab: z.enum(["new", "open", "all"]) })
    .optional(),
});

export async function PUT(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check the settings", 400);
  const { prefs, vacationUntil, ...rest } = parsed.data;
  if (rest.vacation) {
    const site = await prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { sellerFeatures: true } });
    if (!sellerFeatures(site?.sellerFeatures).vacation) return jsonError("Vacation mode is switched off at the moment", 409);
    if (vacationUntil && new Date(vacationUntil) <= new Date()) return jsonError("Choose a return date in the future", 400);
  }
  await prisma.$transaction(async (tx) => {
    await tx.sellerStore.update({
      where: { userId: sellerId },
      data: {
        ...rest,
        ...(vacationUntil !== undefined ? { vacationUntil: vacationUntil ? new Date(vacationUntil) : null } : {}),
        ...(prefs ? { prefs: JSON.stringify(prefs) } : {}),
      },
    });
    const what = rest.vacation !== undefined ? (rest.vacation ? "vacation_on" : "vacation_off") : "changed";
    await logSeller(tx, { userId: sellerId, scope: "settings", refKey: "settings", action: what });
  });
  return jsonOk({ settings: await view(sellerId) });
}
