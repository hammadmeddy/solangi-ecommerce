import type { ModeId } from "@/lib/categories";

/** The client's five seller types and five marketplace models, and how they fit together. */

export const SELLER_TYPES = ["retail", "wholesale", "individual", "service", "manufacturer"] as const;
export type SellerTypeId = (typeof SELLER_TYPES)[number];

export const MODELS = ["c2c", "c2b", "b2c", "b2b", "d2c"] as const;
export type ModelId = (typeof MODELS)[number];

export const isModel = (v: unknown): v is ModelId => (MODELS as readonly unknown[]).includes(v);
export const isSellerType = (v: unknown): v is SellerTypeId => (SELLER_TYPES as readonly unknown[]).includes(v);

/** A model can be used once one of these seller types is approved. */
export const MODEL_TYPES: Record<ModelId, readonly SellerTypeId[]> = {
  c2c: ["individual"],
  c2b: ["individual", "service"],
  b2c: ["retail", "service"],
  b2b: ["wholesale", "manufacturer"],
  d2c: ["manufacturer"],
};

/** The model that opens together with a store's first approved type. */
export const DEFAULT_MODEL: Record<SellerTypeId, ModelId> = {
  retail: "b2c",
  wholesale: "b2b",
  individual: "c2c",
  service: "b2c",
  manufacturer: "d2c",
};

export type ListingKind = "product" | "service";

/** What can be listed under each model. */
export const MODEL_KINDS: Record<ModelId, readonly ListingKind[]> = {
  c2c: ["product"],
  c2b: ["service"],
  b2c: ["product", "service"],
  b2b: ["product"],
  d2c: ["product"],
};

export const SERVICE_PRICING = ["fixed", "hourly", "daily", "project"] as const;
export const CONDITIONS = ["new", "used", "refurbished"] as const;

/** Models with quantity prices. */
export const BULK_MODELS: readonly ModelId[] = ["b2b", "d2c", "b2c"];

/** The shop section a listing shows in. */
export function modeFor(model: ModelId, kind: ListingKind): ModeId {
  if (kind === "service") return "services";
  if (model === "b2b") return "wholesale";
  if (model === "c2c") return "used";
  return "retail";
}

/** Model for listings made before models existed. */
export function modelFromMode(mode: string): ModelId {
  if (mode === "wholesale") return "b2b";
  if (mode === "used") return "c2c";
  if (mode === "services") return "c2b";
  return "b2c";
}

export type TypeStatus = "draft" | "pending" | "under_review" | "approved" | "rejected" | "info_required";
export type ModelStatus = "pending" | "approved" | "rejected" | "suspended" | "inactive";

/** Models these approved seller types allow. */
export function modelsFor(types: readonly SellerTypeId[]): ModelId[] {
  return MODELS.filter((m) => MODEL_TYPES[m].some((t) => types.includes(t)));
}

/* ---- Business information (section B) ---- */

export const PROFILE_FIELDS = [
  "storeName", "businessName", "brandName", "description", "contactPhone", "contactEmail",
  "ownerName", "fatherName", "cnic", "ownerPhone", "ownerEmail", "designation",
  "regType", "regNumber", "companyDetails", "ownershipDetails",
  "country", "province", "city", "district", "area", "address", "postalCode", "mapUrl", "warehouse",
  "subcategories", "services", "activity",
  "ntn", "strn", "taxStatus", "taxpayerType",
] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];
export type BusinessProfile = Partial<Record<ProfileField, string>> & { categories?: string[] };

export const DOC_KINDS = [
  "cnic", "registration", "ownership", "tax", "brand_auth", "manufacturing", "logo", "owner_photo", "other",
] as const;
export type DocKind = (typeof DOC_KINDS)[number];

const COMMON: ProfileField[] = [
  "storeName", "contactPhone", "ownerName", "cnic", "province", "city", "address", "activity",
];

export const REQUIRED_FIELDS: Record<SellerTypeId, ProfileField[]> = {
  retail: COMMON,
  wholesale: [...COMMON, "businessName"],
  individual: COMMON.filter((f) => f !== "activity"),
  service: [...COMMON, "services"],
  manufacturer: [...COMMON, "businessName", "brandName"],
};

/** Each entry needs at least one of its documents. */
export const REQUIRED_DOCS: Record<SellerTypeId, DocKind[][]> = {
  retail: [["cnic"]],
  wholesale: [["cnic"], ["registration", "ownership", "tax"]],
  individual: [["cnic"]],
  service: [["cnic"]],
  manufacturer: [["cnic"], ["manufacturing", "brand_auth"]],
};

export const CHECKS = ["documents", "business", "address", "ownership", "brand"] as const;
export type CheckId = (typeof CHECKS)[number];

/** Fields and documents still missing before a type can be sent for approval. */
export function missingFor(type: SellerTypeId, profile: BusinessProfile, docs: readonly string[]) {
  return {
    fields: REQUIRED_FIELDS[type].filter((f) => !profile[f]?.trim()),
    categories: !profile.categories?.length,
    docs: REQUIRED_DOCS[type].filter((any) => !any.some((d) => docs.includes(d))),
  };
}

export function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
