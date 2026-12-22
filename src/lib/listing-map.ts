import type { Category, Product, ProductOffer } from "@prisma/client";
import type { SellerListing, SellerListingStatus } from "@/lib/seller";
import type { PriceTier } from "@/lib/pricing";
import { detailsSchema, type ListingBody } from "@/lib/listing-schema";
import { modelFromMode, parseJson, type ModelId } from "@/lib/marketplace";

const KNOWN: SellerListingStatus[] = [
  "active", "draft", "out", "pending", "rejected", "inactive", "suspended", "paused",
];

export function parseDetails(raw: string | null | undefined) {
  const parsed = detailsSchema.safeParse(parseJson(raw, {}));
  return parsed.success ? parsed.data : detailsSchema.parse({});
}

export function listingImages(p: Pick<Product, "images" | "imageUrl">): string[] {
  const list = parseJson<string[]>(p.images, []);
  return list.length ? list : p.imageUrl ? [p.imageUrl] : [];
}

export function toSellerListing(
  product: Product & { category: Pick<Category, "name">; offers: ProductOffer[] },
  stats?: { orders: number; units: number; revenuePkr: number },
): SellerListing {
  const status = (KNOWN as string[]).includes(product.status)
    ? (product.status as SellerListingStatus)
    : "draft";
  return {
    id: product.id,
    name: product.name,
    model: (product.model as ModelId) ?? modelFromMode(product.mode),
    kind: product.mode === "services" ? "service" : "product",
    categoryId: product.categoryId,
    category: product.category.name,
    pricePkr: product.pricePkr,
    salePricePkr: product.salePricePkr,
    saleStartsAt: product.saleStartsAt?.toISOString() ?? null,
    saleEndsAt: product.saleEndsAt?.toISOString() ?? null,
    priceTiers: parseJson<PriceTier[]>(product.priceTiers, []),
    stock: product.stock,
    lowStockAt: product.lowStockAt,
    sku: product.sku ?? "",
    condition: product.condition,
    serviceArea: product.serviceArea ?? "",
    minQty: product.minQty,
    maxQty: product.maxQty,
    status,
    description: product.description,
    imageUrl: product.imageUrl,
    images: listingImages(product),
    details: parseDetails(product.details),
    offers: product.offers.map((o) => ({
      model: o.model as ModelId,
      pricePkr: o.pricePkr,
      minQty: o.minQty,
      maxQty: o.maxQty,
      priceTiers: parseJson<PriceTier[]>(o.priceTiers, []),
      status: o.status,
      reviewNote: o.reviewNote,
    })),
    reviewNote: product.reviewNote,
    updatedAt: product.updatedAt.toISOString(),
    stats: { views: product.views, orders: stats?.orders ?? 0, units: stats?.units ?? 0, revenuePkr: stats?.revenuePkr ?? 0 },
  };
}

export function stockLabelFor(stock: number, status?: string) {
  if (status === "out" || stock <= 0) return "Out of stock";
  if (stock < 5) return "Limited";
  return "In stock";
}

/**
 * Status a seller listing gets after a save.
 * - "Save as draft" always gives draft.
 * - A listing that was already approved stays approved when only stock, limits, SKU, sale
 *   price or quantity prices changed (those can only lower the price a customer pays).
 * - Anything else that is submitted goes to admin review.
 */
export function nextListingStatus(existing: Product | null, input: ListingBody): SellerListingStatus {
  if (input.draft) return "draft";
  if (existing && ["active", "out", "inactive"].includes(existing.status)) {
    const changed =
      existing.name !== input.name ||
      existing.pricePkr !== input.pricePkr ||
      existing.categoryId !== input.categoryId ||
      existing.model !== input.model ||
      (existing.mode === "services") !== (input.kind === "service") ||
      existing.description !== (input.description || existing.description) ||
      (existing.condition ?? null) !== input.condition ||
      (existing.serviceArea ?? "") !== input.serviceArea ||
      JSON.stringify(listingImages(existing)) !== JSON.stringify(input.images) ||
      JSON.stringify(parseDetails(existing.details)) !== JSON.stringify(input.details);
    if (!changed) return input.stock > 0 ? "active" : "out";
  }
  return "pending";
}
