import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { couponPatch, toClientCoupon } from "@/lib/coupon-admin";

type Ctx = { params: Promise<{ id: string }> };

/** Edit any field, or just switch `active` on/off. */
export async function PATCH(req: Request, ctx: Ctx) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const { id } = await ctx.params;
  const parsed = couponPatch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the coupon fields", 400);
  if (parsed.data.code) {
    const clash = await prisma.coupon.findUnique({ where: { code: parsed.data.code } });
    if (clash && clash.id !== id) return jsonError("A coupon with this code already exists", 409);
  }
  const coupon = await prisma.coupon.update({ where: { id }, data: parsed.data }).catch(() => null);
  if (!coupon) return jsonError("Coupon not found", 404);
  return jsonOk({ coupon: toClientCoupon(coupon) });
}

/** Deleting keeps past orders intact (they store the code as text). */
export async function DELETE(_req: Request, ctx: Ctx) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const { id } = await ctx.params;
  await prisma.coupon.delete({ where: { id } }).catch(() => null);
  return jsonOk({ ok: true });
}
