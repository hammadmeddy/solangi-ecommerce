import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { couponInput, toClientCoupon } from "@/lib/coupon-admin";

export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const rows = await prisma.coupon.findMany({ where: { sellerId: null }, orderBy: { createdAt: "desc" } });
  return jsonOk({ coupons: rows.map(toClientCoupon) });
}

export async function POST(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = couponInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the coupon fields", 400);
  if (await prisma.coupon.findUnique({ where: { code: parsed.data.code } })) {
    return jsonError("A coupon with this code already exists", 409);
  }
  const coupon = await prisma.coupon.create({ data: parsed.data });
  return jsonOk({ coupon: toClientCoupon(coupon) });
}
