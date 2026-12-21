import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession as getSession } from "@/lib/api-auth";
import { notify } from "@/lib/notify";
import { refreshHomepage } from "@/lib/home-cache";

/** Keeps a product's star rating equal to the average of its approved reviews. */
async function syncProductRating(productId: string | null) {
  if (!productId) return;
  const agg = await prisma.review.aggregate({
    where: { productId, status: "approved" },
    _avg: { rating: true },
    _count: true,
  });
  if (!agg._count || agg._avg.rating == null) return;
  await prisma.product.update({
    where: { id: productId },
    data: { rating: Math.min(5, Math.max(1, Math.round(agg._avg.rating))) },
  });
}

const patchSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  quote: z.string().min(8).max(500).optional(),
  author: z.string().min(2).max(80).optional(),
  meta: z.string().max(120).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  sortOrder: z.number().int().optional(),
});

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return jsonError("Unauthorized", 401);
  }

  try {
    const { id } = await ctx.params;
    const json = await req.json();
    const parsed = patchSchema.safeParse(json);
    if (!parsed.success) return jsonError("Invalid review update", 400);

    const before = await prisma.review.findUnique({ where: { id } });
    if (!before) return jsonError("Review not found", 404);
    const review = await prisma.review.update({
      where: { id },
      data: parsed.data,
      include: { product: { select: { name: true } } },
    });
    await syncProductRating(review.productId);
    if (
      review.userId &&
      review.productId &&
      before.status !== review.status &&
      (review.status === "approved" || review.status === "rejected")
    ) {
      await notify(review.userId, {
        type: "review_update",
        product: review.product?.name ?? review.meta,
        productId: review.productId,
        status: review.status,
      });
    }

    refreshHomepage();
    return jsonOk({
      review: {
        id: review.id,
        quote: review.quote,
        author: review.author,
        meta: review.meta,
        rating: review.rating,
        status: review.status,
        sortOrder: review.sortOrder,
      },
    });
  } catch (err) {
    console.error(err);
    return jsonError("Could not update review", 500);
  }
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return jsonError("Unauthorized", 401);
  }

  try {
    const { id } = await ctx.params;
    const removed = await prisma.review.delete({ where: { id } });
    await syncProductRating(removed.productId);
    refreshHomepage();
    return jsonOk({ ok: true });
  } catch (err) {
    console.error(err);
    return jsonError("Could not delete review", 500);
  }
}
