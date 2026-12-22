import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { logActivity } from "@/lib/activity";

type Ctx = { params: Promise<{ id: string }> };

/** Has this user had this product delivered? Only they may review it. */
async function boughtIt(userId: string, productId: string) {
  const hit = await prisma.orderItem.findFirst({
    where: { productId, itemStatus: { not: "cancelled" }, order: { userId, status: "delivered" } },
    select: { id: true },
  });
  return Boolean(hit);
}

/**
 * Approved reviews for a product, plus what the signed-in user may do:
 * `canReview` once they've received it, `mine` if they've already written one.
 */
export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const session = await getActiveSession();
  const [reviews, mine, eligible] = await Promise.all([
    prisma.review.findMany({
      where: { productId: id, status: "approved" },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    session ? prisma.review.findFirst({ where: { productId: id, userId: session.sub } }) : null,
    session ? boughtIt(session.sub, id) : false,
  ]);
  const average = reviews.length
    ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10
    : null;
  return jsonOk({
    average,
    count: reviews.length,
    reviews: reviews.map((r) => ({
      id: r.id,
      author: r.author,
      rating: r.rating,
      quote: r.quote,
      createdAt: r.createdAt.toISOString(),
      verified: Boolean(r.userId),
    })),
    canReview: Boolean(session && eligible && !mine),
    mine: mine ? { rating: mine.rating, quote: mine.quote, status: mine.status } : null,
  });
}

const bodySchema = z.object({
  rating: z.number().int().min(1).max(5),
  quote: z.string().trim().min(8).max(500),
});

/** One review per customer per product, after delivery. It waits for admin approval. */
export async function POST(req: Request, ctx: Ctx) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in to write a review", 401);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Pick a star rating and write at least 8 characters", 400);

  const { id } = await ctx.params;
  const product = await prisma.product.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!product) return jsonError("Product not found", 404);
  if (!(await boughtIt(session.sub, id))) {
    return jsonError("You can review this product after it's delivered to you", 403);
  }
  if (await prisma.review.findFirst({ where: { productId: id, userId: session.sub } })) {
    return jsonError("You've already reviewed this product", 409);
  }

  const review = await prisma.review.create({
    data: {
      productId: id,
      userId: session.sub,
      author: session.name,
      meta: product.name,
      rating: parsed.data.rating,
      quote: parsed.data.quote,
      status: "pending",
      sortOrder: 100,
    },
  });
  await logActivity(session.sub, "review", product.name, req);
  return jsonOk({ review: { rating: review.rating, quote: review.quote, status: review.status } });
}
