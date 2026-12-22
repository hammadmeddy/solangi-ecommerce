import { z } from "zod";
import { CONDITIONS, MODELS, SERVICE_PRICING } from "@/lib/marketplace";

const text = (max: number) => z.string().trim().max(max).default("");
const qty = z.number().int().min(1).max(100_000).nullable().default(null);
const price = z.number().int().min(1).max(10_000_000);
const tiers = z.array(z.object({ minQty: z.number().int().min(2).max(100_000), pricePkr: price })).max(8).default([]);
const when = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Check the sale dates")
  .nullable()
  .default(null);

export const detailsSchema = z.object({
  subcategory: text(60),
  brand: text(80),
  manufacturer: text(80),
  modelNumber: text(80),
  origin: text(60),
  weight: text(40),
  dimensions: text(60),
  /** A link to a product video */
  videoUrl: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(300)]).default(""),
  specs: z.array(z.object({ name: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(200) })).max(20).default([]),
  deliveryDays: text(40),
  deliveryAreas: text(160),
  pickup: z.boolean().default(false),
  pricing: z.enum(SERVICE_PRICING).default("fixed"),
  duration: text(60),
  hours: text(80),
  booking: text(300),
  terms: text(1000),
});
export type ListingDetails = z.infer<typeof detailsSchema>;

/** What a seller sends when creating or editing a listing. */
export const listingSchema = z.object({
  model: z.enum(MODELS),
  kind: z.enum(["product", "service"]).default("product"),
  name: z.string().trim().min(1).max(120),
  categoryId: z.string().min(1).max(40),
  pricePkr: price,
  salePricePkr: price.nullable().default(null),
  saleStartsAt: when,
  saleEndsAt: when,
  priceTiers: tiers,
  stock: z.number().int().min(0).max(1_000_000),
  lowStockAt: z.number().int().min(0).max(100_000).nullable().default(null),
  sku: text(60),
  condition: z.enum(CONDITIONS).nullable().default(null),
  serviceArea: text(120),
  description: z.string().trim().max(2000).default(""),
  /** Least / most a customer can buy in one order; null clears it */
  minQty: qty,
  maxQty: qty,
  /** Photo URLs from /api/seller/uploads, main photo first */
  images: z.array(z.string().max(200)).max(8).default([]),
  details: detailsSchema.prefault({}),
  /** The same product in other models, each with its own price and limits */
  offers: z
    .array(z.object({ model: z.enum(MODELS), pricePkr: price, minQty: qty, maxQty: qty, priceTiers: tiers }))
    .max(4)
    .default([]),
  /** true = save as draft; false = submit (goes to admin review when needed) */
  draft: z.boolean().default(false),
});
export type ListingBody = z.infer<typeof listingSchema>;
