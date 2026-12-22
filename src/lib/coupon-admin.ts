import type { Coupon } from "@prisma/client";
import { z } from "zod";
import { normalizeCode } from "@/lib/coupons";

const optionalDate = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((v) => (v ? new Date(v) : v === undefined ? undefined : null))
  .refine((d) => d == null || !Number.isNaN(d.getTime()), "Enter a valid date");

export const couponBase = z.object({
    code: z
      .string()
      .min(3, "Code needs at least 3 characters")
      .max(30)
      .transform(normalizeCode)
      .refine((c) => /^[A-Z0-9_-]+$/.test(c), "Use letters, numbers, - or _ only"),
    kind: z.enum(["percent", "fixed"]),
    value: z.number().int().positive("Enter a discount above zero"),
    minOrderPkr: z.number().int().min(0).default(0),
    maxDiscountPkr: z.number().int().positive().nullable().optional(),
    startsAt: optionalDate,
    expiresAt: optionalDate,
    usageLimit: z.number().int().positive().nullable().optional(),
    perUserLimit: z.number().int().positive().default(1),
    active: z.boolean().default(true),
    showToCustomers: z.boolean().default(false),
    description: z.string().trim().max(160).default(""),
});

const percentCap = (c: { kind?: string; value?: number }) =>
  c.kind !== "percent" || c.value === undefined || c.value <= 90;
const capMessage = { message: "A percentage discount can be at most 90%", path: ["value"] };

export const couponInput = couponBase.refine(percentCap, capMessage);
export const couponPatch = couponBase.partial().refine(percentCap, capMessage);

export function toClientCoupon(c: Coupon) {
  return {
    id: c.id,
    code: c.code,
    kind: c.kind,
    value: c.value,
    minOrderPkr: c.minOrderPkr,
    maxDiscountPkr: c.maxDiscountPkr,
    startsAt: c.startsAt?.toISOString() ?? null,
    expiresAt: c.expiresAt?.toISOString() ?? null,
    usageLimit: c.usageLimit,
    perUserLimit: c.perUserLimit,
    usedCount: c.usedCount,
    active: c.active,
    showToCustomers: c.showToCustomers,
    description: c.description,
    createdAt: c.createdAt.toISOString(),
  };
}

export type ClientCoupon = ReturnType<typeof toClientCoupon>;
