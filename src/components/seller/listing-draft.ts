import { detailsDefaults } from "@/lib/listing-defaults";
import type { ListingBody } from "@/lib/listing-schema";
import type { ModelId } from "@/lib/marketplace";
import type { SellerListing, SellerListingStatus } from "@/lib/seller";

/** The listing form's state: what will be sent, plus what it is editing. */
export type ListingDraft = Omit<ListingBody, "draft"> & { id?: string; status?: SellerListingStatus };

export function emptyDraft(model: ModelId): ListingDraft {
  return {
    model,
    kind: model === "c2b" ? "service" : "product",
    name: "",
    categoryId: model === "c2b" ? "services" : "computers",
    pricePkr: 0,
    salePricePkr: null,
    saleStartsAt: null,
    saleEndsAt: null,
    priceTiers: [],
    stock: 1,
    lowStockAt: null,
    sku: "",
    condition: model === "c2c" ? "used" : null,
    serviceArea: "",
    description: "",
    minQty: null,
    maxQty: null,
    images: [],
    details: detailsDefaults(),
    offers: [],
  };
}

export function draftFrom(item: SellerListing, copy = false): ListingDraft {
  return {
    ...(copy ? {} : { id: item.id, status: item.status }),
    model: item.model,
    kind: item.kind,
    name: item.name,
    categoryId: item.categoryId,
    pricePkr: item.pricePkr,
    salePricePkr: item.salePricePkr,
    saleStartsAt: item.saleStartsAt,
    saleEndsAt: item.saleEndsAt,
    priceTiers: item.priceTiers,
    stock: item.stock,
    lowStockAt: item.lowStockAt,
    // SKUs are unique per store, so a copy needs its own.
    sku: copy ? "" : item.sku,
    condition: item.condition as ListingDraft["condition"],
    serviceArea: item.serviceArea,
    description: item.description,
    minQty: item.minQty,
    maxQty: item.maxQty,
    images: item.images,
    details: item.details,
    offers: item.offers.map(({ model, pricePkr, minQty, maxQty, priceTiers }) => ({ model, pricePkr, minQty, maxQty, priceTiers })),
  };
}

const key = (userId: string) => `solangi-listing-draft-${userId}`;

/** Unsaved form contents, kept in this browser until the listing is saved. */
export const autosave = {
  read(userId: string): ListingDraft | null {
    try {
      const raw = localStorage.getItem(key(userId));
      const d = raw ? (JSON.parse(raw) as ListingDraft) : null;
      return d && d.model && Array.isArray(d.images) && d.details ? d : null;
    } catch {
      return null;
    }
  },
  write(userId: string, draft: ListingDraft) {
    try {
      localStorage.setItem(key(userId), JSON.stringify(draft));
    } catch {
      /* storage full or blocked */
    }
  },
  clear(userId: string) {
    try {
      localStorage.removeItem(key(userId));
    } catch {
      /* ignore */
    }
  },
};
