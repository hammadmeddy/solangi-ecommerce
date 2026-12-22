import { z } from "zod";
import { qtyRuleProblem } from "@/lib/qty";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk, productToDemo } from "@/lib/api-map";
import { listingImages, parseDetails } from "@/lib/listing-map";
import { parseJson } from "@/lib/marketplace";
import type { PriceTier } from "@/lib/pricing";
import { requireRoles } from "@/lib/api-auth";

const bodySchema = z.object({
  name: z.string().min(2).max(160),
  categoryId: z.string().min(1),
  pricePkr: z.number().int().positive(),
  stock: z.number().int().min(0).default(10),
  description: z.string().max(2000).optional(),
  mode: z.enum(["retail", "wholesale", "used", "services"]).default("retail"),
  status: z.enum(["active", "draft", "out"]).default("active"),
  sellerName: z.string().max(80).optional(),
  minQty: z.number().int().min(1).max(100_000).nullable().optional(),
  maxQty: z.number().int().min(1).max(100_000).nullable().optional(),
});

export async function GET(req: Request) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;

  const url = new URL(req.url);
  const status = url.searchParams.get("status") ?? "";
  const q = url.searchParams.get("q")?.trim() ?? "";

  const products = await prisma.product.findMany({
    where: {
      // The review queue also shows live listings with an offer in another model waiting.
      ...(status === "pending"
        ? { AND: { OR: [{ status }, { status: { in: ["active", "out"] }, offers: { some: { status: "pending" } } }] } }
        : ["active", "draft", "out", "rejected", "inactive", "suspended", "paused"].includes(status)
          ? { status }
          : {}),
      ...(q ? { OR: [{ name: { contains: q } }, { sellerName: { contains: q } }] } : {}),
    },
    include: { category: true, offers: true, seller: { select: { store: { select: { name: true, status: true } } } } },
    orderBy: { updatedAt: "desc" },
    take: 500,
  });

  return jsonOk({
    products: products.map((product) => ({
      ...productToDemo(product),
      // The saved values, not today's sale price or the limits across models: this feeds an edit form.
      pricePkr: product.pricePkr,
      minQty: product.minQty,
      maxQty: product.maxQty,
      model: product.model,
      salePricePkr: product.salePricePkr,
      saleStartsAt: product.saleStartsAt?.toISOString() ?? null,
      saleEndsAt: product.saleEndsAt?.toISOString() ?? null,
      priceTiers: parseJson<PriceTier[]>(product.priceTiers, []),
      photos: listingImages(product),
      sku: product.sku,
      details: product.details ? parseDetails(product.details) : null,
      offers: product.offers.map((o) => ({
        id: o.id,
        model: o.model,
        pricePkr: o.pricePkr,
        minQty: o.minQty,
        maxQty: o.maxQty,
        priceTiers: parseJson<PriceTier[]>(o.priceTiers, []),
        status: o.status,
      })),
      stock: product.stock,
      status: product.status,
      reviewNote: product.reviewNote,
      sellerId: product.sellerId,
      storeStatus: product.seller?.store?.status ?? null,
      updatedAt: product.updatedAt.toISOString(),
    })),
  });
}

export async function POST(req: Request) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;

  const parsed = bodySchema.safeParse(await req.json());
  if (parsed.success) {
    const qtyProblem = qtyRuleProblem(parsed.data.minQty, parsed.data.maxQty);
    if (qtyProblem) return jsonError(qtyProblem, 400);
  }
  if (!parsed.success) return jsonError("Invalid product", 400);

  const category = await prisma.category.findUnique({
    where: { id: parsed.data.categoryId },
  });
  if (!category) return jsonError("Unknown category", 400);

  const id = `adm-${Date.now().toString(36)}`;
  const product = await prisma.product.create({
    data: {
      id,
      name: parsed.data.name.trim(),
      categoryId: category.id,
      pricePkr: parsed.data.pricePkr,
      stock: parsed.data.stock,
      stockLabel: parsed.data.stock > 0 ? "In stock" : "Out of stock",
      description: parsed.data.description?.trim() || parsed.data.name.trim(),
      sellerName: parsed.data.sellerName?.trim() || "Solangi",
      mode: parsed.data.mode,
      status: parsed.data.status,
      minQty: parsed.data.minQty ?? null,
      maxQty: parsed.data.maxQty ?? null,
    },
    include: { category: true },
  });

  return jsonOk({
    product: { ...productToDemo(product), stock: product.stock, status: product.status },
  });
}
