import type { Product, ProductOffer } from "@prisma/client";
import type { DemoProduct } from "@/lib/products";
import type { ModeId } from "@/lib/categories";
import { listingImages, parseDetails } from "@/lib/listing-map";
import { modeFor, type ModelId } from "@/lib/marketplace";
import { optionLimits, optionUnitPrice, priceOptions, saleActive } from "@/lib/pricing";

/** Include the offers when the caller shows prices, so other models' prices are known. */
export function productToDemo(p: Product & { category?: { name: string }; offers?: ProductOffer[] }): DemoProduct {
  const now = new Date();
  const onSale = saleActive(p, now);
  const options = priceOptions(p, now);
  const limits = optionLimits(options);
  const kind = p.mode === "services" ? "service" : "product";
  const images = listingImages(p);
  const pricePkr = onSale ? p.salePricePkr! : p.pricePkr;
  return {
    id: p.id,
    name: p.name,
    categoryId: p.categoryId,
    category: p.category?.name ?? p.categoryId,
    pricePkr,
    oldPricePkr: onSale ? p.pricePkr : (p.oldPricePkr ?? undefined),
    discountLabel: onSale
      ? `−${Math.max(1, Math.round((1 - pricePkr / p.pricePkr) * 100))}%`
      : (p.discountLabel ?? undefined),
    rating: p.rating,
    description: p.description,
    seller: p.sellerName,
    stockLabel: p.stockLabel,
    mode: (p.mode as ModeId) || "retail",
    minQty: limits.minQty ?? undefined,
    maxQty: limits.maxQty ?? undefined,
    stock: p.stock,
    condition: p.condition ?? undefined,
    serviceArea: p.serviceArea ?? undefined,
    imageUrl: p.imageUrl ?? undefined,
    ...(images.length > 1 ? { images } : {}),
    ...(options.length > 1 || options[0].tiers.length ? { options } : {}),
    ...(options.length > 1
      ? {
          alsoIn: options.slice(1).map((o) => ({
            mode: modeFor(o.model as ModelId, kind),
            pricePkr: optionUnitPrice(o, o.min),
            minQty: o.min,
          })),
        }
      : {}),
    ...(p.details ? { details: parseDetails(p.details) } : {}),
    sellerOwned: Boolean(p.sellerId),
  };
}

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return Response.json(data, { status: 200, ...init });
}

export function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}
