import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { nextListingStatus, stockLabelFor, toSellerListing } from "@/lib/listing-map";
import { saveImageUpload } from "@/lib/uploads";
import { listingSchema } from "@/lib/listing-schema";
import { qtyRuleProblem } from "@/lib/qty";


export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;

  const products = await prisma.product.findMany({
    where: { sellerId: gate.session.sub },
    include: { category: true },
    orderBy: { updatedAt: "desc" },
  });

  return jsonOk({ listings: products.map(toSellerListing) });
}

export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;

  const parsed = listingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check the listing fields", 400);
  const qtyProblem = qtyRuleProblem(parsed.data.minQty, parsed.data.maxQty);
  if (qtyProblem) return jsonError(qtyProblem, 400);

  const input = parsed.data;
  const category = await prisma.category.findUnique({ where: { id: input.categoryId } });
  if (!category) return jsonError("Choose a valid category", 400);

  const id = `listing-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  let imageUrl: string | null = null;
  if (input.imageDataUrl) {
    try {
      imageUrl = await saveImageUpload("product", id, input.imageDataUrl);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : "Image upload failed", 400);
    }
  }

  const store = await prisma.sellerStore.findUnique({ where: { userId: gate.session.sub } });
  const status = nextListingStatus(null, { ...input, imageUrl });
  const product = await prisma.product.create({
    data: {
      id,
      name: input.name.trim(),
      categoryId: category.id,
      pricePkr: input.pricePkr,
      description: input.description?.trim() || `${input.name.trim()} from ${store?.name ?? "Solangi"}.`,
      sellerName: store?.name || gate.session.name,
      stock: input.stock,
      ...(input.minQty !== undefined ? { minQty: input.minQty } : {}),
      ...(input.maxQty !== undefined ? { maxQty: input.maxQty } : {}),
      stockLabel: stockLabelFor(input.stock, status),
      status,
      mode: "retail",
      imageUrl,
      sellerId: gate.session.sub,
    },
    include: { category: true },
  });

  return jsonOk({ listing: toSellerListing(product) }, { status: 201 });
}
