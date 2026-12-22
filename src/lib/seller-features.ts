/** Parts of the seller panel the admin can switch off. */
export const SELLER_FEATURES = ["coupons", "campaigns", "vacation", "withdrawals"] as const;
export type SellerFeature = (typeof SELLER_FEATURES)[number];

export function sellerFeatures(value: string | null | undefined): Record<SellerFeature, boolean> {
  const on = value == null ? [...SELLER_FEATURES] : value.split(",");
  return Object.fromEntries(SELLER_FEATURES.map((f) => [f, on.includes(f)])) as Record<SellerFeature, boolean>;
}
