import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { toSellerListing } from "@/lib/listing-map";
import { listingSchema } from "@/lib/listing-schema";
import { LISTING_INCLUDE, ListingError, saveListing } from "@/lib/listing-save";
import { ensureSellerDefaults } from "@/lib/seller-business";

export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  await ensureSellerDefaults(sellerId);

  const [products, sold] = await Promise.all([
    prisma.product.findMany({ where: { sellerId }, include: LISTING_INCLUDE, orderBy: { updatedAt: "desc" } }),
    prisma.orderItem.findMany({
      where: { sellerId, productId: { not: null }, itemStatus: { not: "cancelled" } },
      select: { productId: true, qty: true, pricePkr: true },
    }),
  ]);
  const stats = new Map<string, { orders: number; units: number; revenuePkr: number }>();
  for (const line of sold) {
    const s = stats.get(line.productId!) ?? { orders: 0, units: 0, revenuePkr: 0 };
    s.orders += 1;
    s.units += line.qty;
    s.revenuePkr += line.qty * line.pricePkr;
    stats.set(line.productId!, s);
  }
  return jsonOk({ listings: products.map((p) => toSellerListing(p, stats.get(p.id))) });
}

export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const parsed = listingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check the listing fields", 400);
  try {
    const product = await saveListing({ id: gate.session.sub, name: gate.session.name }, parsed.data, null);
    return jsonOk({ listing: toSellerListing(product!) }, { status: 201 });
  } catch (err) {
    if (err instanceof ListingError) return jsonError(err.message, err.status);
    throw err;
  }
}
