import type { Coupon, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export class CouponError extends Error {}

export function normalizeCode(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

export function discountFor(coupon: Pick<Coupon, "kind" | "value" | "maxDiscountPkr">, subtotalPkr: number) {
  let off =
    coupon.kind === "fixed" ? coupon.value : Math.floor((subtotalPkr * coupon.value) / 100);
  if (coupon.maxDiscountPkr != null) off = Math.min(off, coupon.maxDiscountPkr);
  return Math.max(0, Math.min(off, subtotalPkr));
}

/**
 * Checks a code for this customer and basket. Throws CouponError with a
 * message the shopper can read. Does not use the coupon up.
 */
export async function checkCoupon(
  rawCode: string,
  userId: string | null | undefined,
  lines: { sellerId: string | null; amountPkr: number }[],
  tx: Prisma.TransactionClient = prisma,
) {
  const code = normalizeCode(rawCode);
  if (!userId) throw new CouponError("Sign in to use a coupon");
  const coupon = await tx.coupon.findUnique({ where: { code } });
  const now = new Date();
  if (!coupon || !coupon.active || coupon.suspended) throw new CouponError("This coupon code isn't valid");
  if (coupon.startsAt && coupon.startsAt > now) throw new CouponError("This coupon isn't active yet");
  if (coupon.expiresAt && coupon.expiresAt <= now) throw new CouponError("This coupon has expired");
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
    throw new CouponError("This coupon has been fully used");
  }
  // A seller's coupon only counts, and only takes money off, their own products.
  const subtotalPkr = lines.reduce((n, l) => n + (!coupon.sellerId || l.sellerId === coupon.sellerId ? l.amountPkr : 0), 0);
  if (coupon.sellerId && subtotalPkr === 0) throw new CouponError("This coupon is for another seller's products");
  if (subtotalPkr < coupon.minOrderPkr) {
    throw new CouponError(`Spend at least Rs ${coupon.minOrderPkr.toLocaleString("en-PK")} to use this coupon`);
  }
  const usedByMe = await tx.order.count({
    where: { userId, couponCode: code, status: { not: "cancelled" } },
  });
  if (usedByMe >= coupon.perUserLimit) throw new CouponError("You've already used this coupon");

  return { coupon, discountPkr: discountFor(coupon, subtotalPkr) };
}

/** Takes one use of the coupon; fails if the last use was taken in the meantime. */
export async function claimCoupon(coupon: Coupon, tx: Prisma.TransactionClient) {
  const res = await tx.coupon.updateMany({
    where: {
      id: coupon.id,
      ...(coupon.usageLimit != null ? { usedCount: { lt: coupon.usageLimit } } : {}),
    },
    data: { usedCount: { increment: 1 } },
  });
  if (res.count !== 1) throw new CouponError("This coupon has been fully used");
}

/** Gives a use back when an order that used it is cancelled. */
export async function releaseCoupon(code: string | null, tx: Prisma.TransactionClient) {
  if (!code) return;
  await tx.coupon.updateMany({
    where: { code, usedCount: { gt: 0 } },
    data: { usedCount: { decrement: 1 } },
  });
}
