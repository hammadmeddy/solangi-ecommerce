/** Quantity rules shared by the product page, the cart and the order API. */
export const QTY_CAP = 999;

export function qtyLimits(p: { minQty?: number | null; maxQty?: number | null; stock?: number | null }) {
  const min = Math.max(1, p.minQty ?? 1);
  let max = Math.min(QTY_CAP, p.maxQty ?? QTY_CAP, p.stock ?? QTY_CAP);
  if (max < min) max = min; // the order API then says how many are left
  return { min, max };
}

export function clampQty(qty: number, limits: { min: number; max: number }) {
  if (!Number.isFinite(qty)) return limits.min;
  return Math.min(limits.max, Math.max(limits.min, Math.floor(qty)));
}

/** Optional min/max per order, as sellers and admins send them. */
export function qtyRuleProblem(minQty?: number | null, maxQty?: number | null) {
  if (minQty != null && maxQty != null && maxQty < minQty) {
    return "Maximum per order can't be less than the minimum";
  }
  return null;
}
