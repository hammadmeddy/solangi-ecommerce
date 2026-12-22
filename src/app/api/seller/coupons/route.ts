import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { couponInput, toClientCoupon } from "@/lib/coupon-admin";
import { sellerFeatures } from "@/lib/seller-features";

/** A coupon for the seller's own products. The discount comes out of the seller's earnings. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const site = await prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { sellerFeatures: true } });
  if (!sellerFeatures(site?.sellerFeatures).coupons) return jsonError("Seller coupons are switched off at the moment", 409);
  const parsed = couponInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the coupon fields", 400);
  const v = parsed.data;
  if (v.startsAt && v.expiresAt && v.expiresAt <= v.startsAt) return jsonError("The coupon must end after it starts", 400);
  if (v.kind === "fixed" && v.minOrderPkr < v.value) return jsonError("The minimum order must be at least the discount", 400);
  if ((await prisma.coupon.count({ where: { sellerId: gate.session.sub, active: true } })) >= 20) {
    return jsonError("You can have up to 20 coupons switched on", 409);
  }
  if (await prisma.coupon.findUnique({ where: { code: v.code } })) return jsonError("This code is taken. Choose another one.", 409);
  const coupon = await prisma.coupon.create({ data: { ...v, sellerId: gate.session.sub } });
  return jsonOk({ coupon: toClientCoupon(coupon) }, { status: 201 });
}
