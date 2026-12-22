import type { DemoProduct } from "@/lib/products";
import { quote } from "@/lib/pricing";

/** Unit price of a shop product for a quantity, by the same rule the order API uses. */
export function unitPriceFor(product: DemoProduct, qty: number) {
  if (!product.options) return product.pricePkr;
  return quote(product.options, qty)?.unitPkr ?? product.pricePkr;
}

/** Quantities allowed, e.g. "1–5, 50+", when this one is not; null when it is fine. */
export function qtyProblem(product: DemoProduct, qty: number) {
  if (!product.options || quote(product.options, qty)) return null;
  return [...product.options]
    .sort((a, b) => a.min - b.min)
    .map((o) => (o.max == null ? `${o.min}+` : o.min === o.max ? `${o.min}` : `${o.min}–${o.max}`))
    .join(", ");
}
