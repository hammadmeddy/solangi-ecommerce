import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { checkCoupon, CouponError } from "@/lib/coupons";
import { priceOptions, quote } from "@/lib/pricing";

const bodySchema = z.object({
  code: z.string().trim().min(1).max(40),
  lines: z
    .array(z.object({ productId: z.string().min(1), qty: z.number().int().positive().max(999) }))
    .min(1)
    .max(50),
});

/** Previews a coupon against the basket at today's prices. The order route checks again. */
export async function POST(req: Request) {
  const session = await getActiveSession();
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a coupon code", 400);

  const products = await prisma.product.findMany({
    where: { id: { in: parsed.data.lines.map((l) => l.productId) } },
    include: { offers: true },
  });
  const options = new Map(products.map((p) => [p.id, priceOptions(p)]));
  const sellerOf = new Map(products.map((p) => [p.id, p.sellerId]));
  const lines = parsed.data.lines.map((l) => ({
    sellerId: sellerOf.get(l.productId) ?? null,
    amountPkr: (quote(options.get(l.productId) ?? [], l.qty)?.unitPkr ?? 0) * l.qty,
  }));
  const subtotalPkr = lines.reduce((sum, l) => sum + l.amountPkr, 0);

  try {
    const { coupon, discountPkr } = await checkCoupon(parsed.data.code, session?.sub, lines);
    return jsonOk({
      code: coupon.code,
      discountPkr,
      subtotalPkr,
      totalPkr: subtotalPkr - discountPkr,
      description: coupon.description,
    });
  } catch (err) {
    if (err instanceof CouponError) return jsonError(err.message, 409);
    throw err;
  }
}
