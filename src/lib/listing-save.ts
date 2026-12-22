import type { Prisma, Product, ProductOffer } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ensureSellerDefaults, liveModels, logSeller } from "@/lib/seller-business";
import { listingImages, nextListingStatus, stockLabelFor } from "@/lib/listing-map";
import type { ListingBody } from "@/lib/listing-schema";
import { BULK_MODELS, MODEL_KINDS, modeFor } from "@/lib/marketplace";
import { tiersProblem } from "@/lib/pricing";
import { qtyRuleProblem } from "@/lib/qty";
import { deleteManagedUpload } from "@/lib/uploads";

export class ListingError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Services have no stock to run out of. */
const SERVICE_STOCK = 1_000_000;

export const LISTING_INCLUDE = { category: true, offers: true } as const;

function checkRules(input: ListingBody) {
  if (!MODEL_KINDS[input.model].includes(input.kind)) {
    throw new ListingError(
      input.kind === "service" ? "Services can't be listed under this model" : "This model is for services only",
    );
  }
  const problem =
    qtyRuleProblem(input.minQty, input.maxQty) ??
    tiersProblem(input.priceTiers, input.pricePkr, input.minQty) ??
    (input.priceTiers.length && !BULK_MODELS.includes(input.model) ? "Quantity prices aren't available in this model" : null);
  if (problem) throw new ListingError(problem);
  if (input.salePricePkr != null) {
    if (input.salePricePkr >= input.pricePkr) throw new ListingError("The sale price must be lower than the regular price");
    if (input.saleStartsAt && input.saleEndsAt && Date.parse(input.saleEndsAt) <= Date.parse(input.saleStartsAt)) {
      throw new ListingError("The sale must end after it starts");
    }
  }
  const seen = new Set<string>([input.model]);
  for (const o of input.offers) {
    if (seen.has(o.model)) throw new ListingError("Each marketplace model can be used once per product");
    seen.add(o.model);
    if (!MODEL_KINDS[o.model].includes(input.kind)) {
      throw new ListingError(input.kind === "service" ? "Services can't be listed under this model" : "This model is for services only");
    }
    const p =
      qtyRuleProblem(o.minQty, o.maxQty) ??
      tiersProblem(o.priceTiers, o.pricePkr, o.minQty) ??
      (o.priceTiers.length && !BULK_MODELS.includes(o.model) ? "Quantity prices aren't available in this model" : null);
    if (p) throw new ListingError(p);
  }
}

/** Photos must be ones this seller uploaded, or already on one of their listings. */
async function checkImages(input: ListingBody, sellerId: string, existing: Product | null) {
  const had = existing ? listingImages(existing) : [];
  const mine = `/uploads/product/${sellerId}-`;
  for (const url of input.images) {
    if (had.includes(url) || (url.startsWith(mine) && /^[\w./-]+$/.test(url) && !url.includes(".."))) continue;
    // A copy of a listing made before photos were named after the seller.
    if (!(await prisma.product.count({ where: { sellerId, imageUrl: url } }))) {
      throw new ListingError("Upload the photos again");
    }
  }
}

/** Creates or updates a seller's listing. Used by the form and by bulk upload. */
export async function saveListing(
  seller: { id: string; name: string },
  input: ListingBody,
  existing: (Product & { offers: ProductOffer[] }) | null,
  /** Check everything but save nothing */
  dryRun = false,
) {
  await ensureSellerDefaults(seller.id);
  if (existing?.status === "suspended") {
    throw new ListingError("Solangi suspended this listing. Contact support to change it.", 409);
  }
  checkRules(input);
  await checkImages(input, seller.id, existing);
  const live = await liveModels(seller.id);
  if (!input.draft) {
    for (const m of [input.model, ...input.offers.map((o) => o.model)]) {
      if (!live.includes(m)) {
        throw new ListingError(`${m.toUpperCase()} isn't approved for your store yet. Save as draft, or ask for it under Marketplace models.`, 409);
      }
    }
  }
  const category = await prisma.category.findUnique({ where: { id: input.categoryId } });
  if (!category) throw new ListingError("Choose a valid category");
  if (input.sku) {
    const clash = await prisma.product.findFirst({
      where: { sellerId: seller.id, sku: input.sku, ...(existing ? { NOT: { id: existing.id } } : {}) },
      select: { name: true },
    });
    if (clash) throw new ListingError(`SKU ${input.sku} is already used by "${clash.name}"`, 409);
  }
  if (dryRun) return null;

  const store = await prisma.sellerStore.findUnique({ where: { userId: seller.id }, select: { name: true } });
  if (input.kind === "service") input = { ...input, stock: SERVICE_STOCK, lowStockAt: null };
  const status = nextListingStatus(existing, input);
  const data = {
    name: input.name,
    categoryId: category.id,
    pricePkr: input.pricePkr,
    salePricePkr: input.salePricePkr,
    saleStartsAt: input.saleStartsAt ? new Date(input.saleStartsAt) : null,
    saleEndsAt: input.saleEndsAt ? new Date(input.saleEndsAt) : null,
    priceTiers: input.priceTiers.length ? JSON.stringify(input.priceTiers) : null,
    stock: input.stock,
    lowStockAt: input.lowStockAt,
    sku: input.sku || null,
    condition: input.condition,
    serviceArea: input.serviceArea || null,
    minQty: input.minQty,
    maxQty: input.maxQty,
    description: input.description || existing?.description || `${input.name} from ${store?.name ?? "Solangi"}.`,
    images: input.images.length ? JSON.stringify(input.images) : null,
    imageUrl: input.images[0] ?? null,
    details: JSON.stringify(input.details),
    model: input.model,
    mode: modeFor(input.model, input.kind),
    status,
    stockLabel: stockLabelFor(input.stock, status),
    ...(status === "pending" ? { reviewNote: null } : {}),
  } satisfies Prisma.ProductUncheckedUpdateInput;

  const product = await prisma.$transaction(async (tx) => {
    const id = existing?.id ?? `listing-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    if (existing) await tx.product.update({ where: { id }, data });
    else await tx.product.create({ data: { ...data, id, sellerId: seller.id, sellerName: store?.name || seller.name } });

    await tx.productOffer.deleteMany({ where: { productId: id, model: { notIn: input.offers.map((o) => o.model) } } });
    for (const o of input.offers) {
      const old = existing?.offers.find((x) => x.model === o.model);
      const row = {
        pricePkr: o.pricePkr,
        minQty: o.minQty,
        maxQty: o.maxQty,
        priceTiers: o.priceTiers.length ? JSON.stringify(o.priceTiers) : null,
      };
      // Like the listing itself: a new price needs review, new limits don't.
      const keep = old && old.pricePkr === o.pricePkr && old.status !== "rejected";
      await tx.productOffer.upsert({
        where: { productId_model: { productId: id, model: o.model } },
        create: { ...row, productId: id, model: o.model },
        update: { ...row, ...(keep ? {} : { status: "pending", reviewNote: null }) },
      });
    }
    if (!existing || existing.status !== status) {
      await logSeller(tx, { userId: seller.id, scope: "listing", refKey: id, action: status });
    } else {
      await logSeller(tx, { userId: seller.id, scope: "listing", refKey: id, action: "edited" });
    }
    return tx.product.findUniqueOrThrow({ where: { id }, include: LISTING_INCLUDE });
  });

  if (existing) await deleteUnusedImages(listingImages(existing).filter((u) => !input.images.includes(u)));
  return product;
}

/** Deletes photo files no listing uses any more (a duplicated listing shares its photos). */
export async function deleteUnusedImages(urls: string[]) {
  for (const url of urls) {
    const used = await prisma.product.count({ where: { OR: [{ imageUrl: url }, { images: { contains: `"${url}"` } }] } });
    if (!used) await deleteManagedUpload(url);
  }
}

