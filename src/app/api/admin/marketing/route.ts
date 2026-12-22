import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { applyCampaign, campaignRows, clearCampaign, isPriceCampaign } from "@/lib/campaigns";
import { toClientCoupon } from "@/lib/coupon-admin";
import { logSeller } from "@/lib/seller-business";
import { notify } from "@/lib/notify";
import { refreshHomepage } from "@/lib/home-cache";

export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const [campaigns, coupons, stores] = await Promise.all([
    campaignRows({}),
    prisma.coupon.findMany({ where: { sellerId: { not: null } }, orderBy: { createdAt: "desc" }, take: 300 }),
    prisma.sellerStore.findMany({ select: { userId: true, name: true } }),
  ]);
  const name = new Map(stores.map((s) => [s.userId, s.name]));
  return jsonOk({ campaigns, coupons: coupons.map((c) => ({ ...toClientCoupon(c), suspended: c.suspended, store: name.get(c.sellerId!) ?? "" })) });
}

const schema = z.object({
  what: z.enum(["campaign", "coupon"]),
  id: z.string(),
  action: z.enum(["approve", "reject", "suspend", "restore"]),
  note: z.string().trim().max(180).optional(),
});

export async function PATCH(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid change", 400);
  const { what, id, action, note } = parsed.data;
  if ((action === "reject" || action === "suspend") && !note) return jsonError("Tell the seller why", 400);

  if (what === "coupon") {
    if (action === "approve" || action === "reject") return jsonError("Coupons are suspended or restored", 400);
    const c = await prisma.coupon.findFirst({ where: { id, sellerId: { not: null } } });
    if (!c) return jsonError("Coupon not found", 404);
    await prisma.coupon.update({ where: { id }, data: { suspended: action === "suspend" } });
    await notify(c.sellerId, { type: "seller_update", what: "coupon", name: c.code, status: action === "suspend" ? "suspended" : "restored", note });
    return jsonOk({ ok: true });
  }

  const from = { approve: "pending", reject: "pending", suspend: "approved", restore: "suspended" }[action];
  const to = { approve: "approved", reject: "rejected", suspend: "suspended", restore: "approved" }[action];
  const c = await prisma.sellerCampaign.findUnique({ where: { id } });
  if (!c) return jsonError("Campaign not found", 404);
  if (to === "approved" && c.endsAt <= new Date()) return jsonError("This campaign's dates have passed", 409);
  const moved = await prisma.$transaction(async (tx) => {
    const res = await tx.sellerCampaign.updateMany({ where: { id, status: from }, data: { status: to, note: note ?? "" } });
    if (!res.count) return false;
    if (action === "suspend") await clearCampaign(c, tx);
    if (action === "restore" && isPriceCampaign(c.kind)) await applyCampaign(c, tx);
    await logSeller(tx, { userId: c.sellerId, scope: "campaign", refKey: id, action: to, note, byAdmin: true });
    return true;
  });
  if (!moved) return jsonError("This campaign was already changed. Refresh and try again.", 409);
  refreshHomepage();
  await notify(c.sellerId, { type: "seller_update", what: "campaign", name: c.name, status: action === "restore" ? "restored" : to, note });
  return jsonOk({ ok: true });
}
