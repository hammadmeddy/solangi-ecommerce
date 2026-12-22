import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { stockLabelFor, toSellerListing } from "@/lib/listing-map";
import { LISTING_INCLUDE } from "@/lib/listing-save";
import { liveModels, logSeller } from "@/lib/seller-business";

const bodySchema = z.object({ visible: z.boolean() });

/** Hide an approved listing from the shop, or show it again. No new review is needed. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const userId = gate.session.sub;
  const { id } = await ctx.params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Nothing to update", 400);

  const product = await prisma.product.findUnique({ where: { id } });
  if (!product || product.sellerId !== userId) return jsonError("Listing not found", 404);
  const from = parsed.data.visible ? ["inactive"] : ["active", "out"];
  if (!from.includes(product.status)) return jsonError("Only approved listings can be hidden or shown", 409);

  let status = "inactive";
  if (parsed.data.visible) {
    const live = await liveModels(userId);
    status = !product.model || (live as string[]).includes(product.model) ? (product.stock > 0 ? "active" : "out") : "paused";
  }
  const updated = await prisma.$transaction(async (tx) => {
    await logSeller(tx, { userId, scope: "listing", refKey: id, action: status });
    return tx.product.update({
      where: { id },
      data: { status, stockLabel: stockLabelFor(product.stock, status) },
      include: LISTING_INCLUDE,
    });
  });
  return jsonOk({ listing: toSellerListing(updated) });
}
