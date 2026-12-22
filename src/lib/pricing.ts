import { QTY_CAP } from "@/lib/qty";
import { parseJson } from "@/lib/marketplace";

/**
 * One place that decides what a unit costs. The product page, cart, coupon check and
 * order API all use it, so the price shown is the price charged.
 */

export type PriceTier = { minQty: number; pricePkr: number };

/** One way to buy a product: its main listing, or an approved offer in another model. */
export type PriceOption = {
  /** null = Solangi's own product */
  model: string | null;
  /** Unit price now, before quantity prices (sale price while the sale runs) */
  pricePkr: number;
  min: number;
  /** null = no limit */
  max: number | null;
  tiers: PriceTier[];
};

type PricedProduct = {
  pricePkr: number;
  minQty: number | null;
  maxQty: number | null;
  model?: string | null;
  salePricePkr?: number | null;
  saleStartsAt?: Date | null;
  saleEndsAt?: Date | null;
  priceTiers?: string | null;
  offers?: {
    model: string;
    pricePkr: number;
    minQty: number | null;
    maxQty: number | null;
    priceTiers: string | null;
    status: string;
  }[];
};

export function saleActive(
  p: Pick<PricedProduct, "pricePkr" | "salePricePkr" | "saleStartsAt" | "saleEndsAt">,
  now = new Date(),
) {
  return (
    p.salePricePkr != null &&
    p.salePricePkr < p.pricePkr &&
    (!p.saleStartsAt || p.saleStartsAt <= now) &&
    (!p.saleEndsAt || p.saleEndsAt > now)
  );
}

export function priceOptions(p: PricedProduct, now = new Date()): PriceOption[] {
  const main: PriceOption = {
    model: p.model ?? null,
    pricePkr: saleActive(p, now) ? p.salePricePkr! : p.pricePkr,
    min: Math.max(1, p.minQty ?? 1),
    max: p.maxQty ?? null,
    tiers: parseJson<PriceTier[]>(p.priceTiers, []),
  };
  const others = (p.offers ?? [])
    .filter((o) => o.status === "active")
    .map((o) => ({
      model: o.model,
      pricePkr: o.pricePkr,
      min: Math.max(1, o.minQty ?? 1),
      max: o.maxQty,
      tiers: parseJson<PriceTier[]>(o.priceTiers, []),
    }));
  return [main, ...others];
}

export function optionUnitPrice(o: PriceOption, qty: number) {
  return o.tiers.reduce((best, t) => (qty >= t.minQty ? Math.min(best, t.pricePkr) : best), o.pricePkr);
}

/**
 * The best option for a quantity: the cheapest whose limits allow it (the main listing
 * wins a tie). null when no option allows the quantity.
 */
export function quote(options: PriceOption[], qty: number): { unitPkr: number; model: string | null } | null {
  let best: { unitPkr: number; model: string | null } | null = null;
  for (const o of options) {
    if (qty < o.min || (o.max != null && qty > o.max)) continue;
    const unitPkr = optionUnitPrice(o, qty);
    if (!best || unitPkr < best.unitPkr) best = { unitPkr, model: o.model };
  }
  return best;
}

/** Overall limits across the options, as Product.minQty / maxQty used to give. */
export function optionLimits(options: PriceOption[]) {
  const min = Math.min(...options.map((o) => o.min));
  const max = options.some((o) => o.max == null) ? null : Math.max(...options.map((o) => o.max ?? QTY_CAP));
  return { minQty: min > 1 ? min : null, maxQty: max };
}

/** "1–5 or at least 50": the quantities that can be ordered, for error messages. */
export function allowedText(options: PriceOption[]) {
  return [...options]
    .sort((a, b) => a.min - b.min)
    .map((o) => (o.max == null ? `at least ${o.min}` : o.min === o.max ? `${o.min}` : `${o.min}–${o.max}`))
    .join(" or ");
}

/** Problem with quantity prices as a seller entered them, or null. */
export function tiersProblem(tiers: PriceTier[], pricePkr: number, minQty?: number | null) {
  let last: PriceTier = { minQty: Math.max(1, minQty ?? 1), pricePkr };
  for (const t of tiers) {
    if (t.minQty <= last.minQty) return "Each quantity price must start at a higher quantity than the one before";
    if (t.pricePkr >= last.pricePkr) return "Each quantity price must be lower than the one before";
    last = t;
  }
  return null;
}
