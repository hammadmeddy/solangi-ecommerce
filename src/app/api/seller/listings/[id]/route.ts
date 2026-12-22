import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { listingImages, toSellerListing } from "@/lib/listing-map";
import { listingSchema } from "@/lib/listing-schema";
import { deleteUnusedImages, LISTING_INCLUDE, ListingError, saveListing } from "@/lib/listing-save";

async function ownListing(sellerId: string, id: string) {
  const product = await prisma.product.findUnique({ where: { id }, include: LISTING_INCLUDE });
  return product && product.sellerId === sellerId ? product : null;
}

type Ctx = { params: Promise<{ id: string }> };

/** Status history of one listing. */
export async function GET(_req: Request, ctx: Ctx) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const { id } = await ctx.params;
  if (!(await ownListing(gate.session.sub, id))) return jsonError("Listing not found", 404);
  const history = await prisma.sellerHistory.findMany({
    where: { userId: gate.session.sub, scope: "listing", refKey: id },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, action: true, note: true, byAdmin: true, createdAt: true },
  });
  return jsonOk({ history });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const { id } = await ctx.params;
  const existing = await ownListing(gate.session.sub, id);
  if (!existing) return jsonError("Listing not found", 404);

  const parsed = listingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check the listing fields", 400);
  try {
    const product = await saveListing({ id: gate.session.sub, name: gate.session.name }, parsed.data, existing);
    return jsonOk({ listing: toSellerListing(product!) });
  } catch (err) {
    if (err instanceof ListingError) return jsonError(err.message, err.status);
    throw err;
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const { id } = await ctx.params;

  const existing = await ownListing(gate.session.sub, id);
  if (!existing) return jsonError("Listing not found", 404);

  const used = await prisma.orderItem.count({ where: { productId: id } });
  if (used > 0) {
    return jsonError("This listing is on an order. Hide it instead.", 409);
  }

  await prisma.product.delete({ where: { id } });
  await deleteUnusedImages(listingImages(existing));
  return jsonOk({ ok: true });
}
