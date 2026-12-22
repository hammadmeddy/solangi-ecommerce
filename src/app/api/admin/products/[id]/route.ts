import { z } from "zod";
import { qtyRuleProblem } from "@/lib/qty";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk, productToDemo } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { notify } from "@/lib/notify";
import { ensureSellerDefaults, liveModels, logSeller } from "@/lib/seller-business";
import { notifyListingDecision, type EmailResult } from "@/lib/decision-mail";

const patchSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  categoryId: z.string().min(1).optional(),
  pricePkr: z.number().int().positive().optional(),
  stock: z.number().int().min(0).optional(),
  description: z.string().max(2000).optional(),
  mode: z.enum(["retail", "wholesale", "used", "services"]).optional(),
  status: z.enum(["active", "draft", "out", "pending", "rejected", "inactive", "suspended", "paused"]).optional(),
  sellerName: z.string().max(80).optional(),
  minQty: z.number().int().min(1).max(100_000).nullable().optional(),
  maxQty: z.number().int().min(1).max(100_000).nullable().optional(),
  /** Shown to the seller, e.g. why a listing was rejected */
  reviewNote: z.string().max(180).nullable().optional(),
  /** Decide an offer of this product in another marketplace model */
  offer: z
    .object({ id: z.string(), status: z.enum(["active", "rejected"]), reviewNote: z.string().max(180).optional() })
    .optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;

  const { id } = await params;
  const parsed = patchSchema.safeParse(await req.json());
  if (!parsed.success) return jsonError("Invalid product", 400);

  const existing = await prisma.product.findUnique({
    where: { id },
    include: { seller: { select: { name: true, email: true } } },
  });
  if (!existing) return jsonError("Product not found", 404);
  const { offer, ...fields } = parsed.data;
  if (offer) {
    const row = await prisma.productOffer.findFirst({ where: { id: offer.id, productId: id } });
    if (!row || !existing.sellerId) return jsonError("Offer not found", 404);
    if (offer.status === "rejected" && !offer.reviewNote) return jsonError("Give the seller a reason for rejecting", 400);
    const live = (await liveModels(existing.sellerId)) as string[];
    const next = offer.status === "active" && !live.includes(row.model) ? "paused" : offer.status;
    await prisma.$transaction(async (tx) => {
      await tx.productOffer.update({ where: { id: row.id }, data: { status: next, reviewNote: offer.reviewNote ?? null } });
      await logSeller(tx, {
        userId: existing.sellerId!, scope: "listing", refKey: id, byAdmin: true,
        action: offer.status === "active" ? "offer_approved" : "offer_rejected",
        note: `${row.model.toUpperCase()}${offer.reviewNote ? `: ${offer.reviewNote}` : ""}`,
      });
    });
    await notify(existing.sellerId, {
      type: "seller_update", what: "listing", name: `${existing.name} (${row.model.toUpperCase()})`,
      status: offer.status === "active" ? "approved" : "rejected", note: offer.reviewNote,
    });
    return jsonOk({ ok: true });
  }
  const qtyProblem = qtyRuleProblem(
    parsed.data.minQty !== undefined ? parsed.data.minQty : existing.minQty,
    parsed.data.maxQty !== undefined ? parsed.data.maxQty : existing.maxQty,
  );
  if (qtyProblem) return jsonError(qtyProblem, 400);

  const stock = parsed.data.stock ?? existing.stock;
  let status = parsed.data.status ?? existing.status;
  if (status === "active" && stock === 0) status = "out";
  if (status === "out" && stock > 0 && parsed.data.status === undefined) status = "active";
  if ((parsed.data.status === "rejected" || (parsed.data.status === "suspended" && existing.sellerId)) && !parsed.data.reviewNote) {
    return jsonError("Give the seller a reason", 400);
  }
  if (existing.sellerId && existing.model && (status === "active" || status === "out")) {
    await ensureSellerDefaults(existing.sellerId);
    if (!((await liveModels(existing.sellerId)) as string[]).includes(existing.model)) {
      return jsonError(`The seller's ${existing.model.toUpperCase()} model isn't active. Approve it under Seller types first.`, 409);
    }
  }
  // Only seller listings coming out of review get an email.
  let decision: "approved" | "rejected" | null = null;
  if (existing.seller) {
    if (parsed.data.status === "rejected" && existing.status !== "rejected") decision = "rejected";
    else if (
      (parsed.data.status === "active" || parsed.data.status === "out") &&
      (existing.status === "pending" || existing.status === "rejected")
    ) {
      decision = "approved";
    }
  }

  const product = await prisma.product.update({
    where: { id },
    data: {
      ...fields,
      stockLabel: stock > 0 ? "In stock" : "Out of stock",
      status,
      ...(status === "active" && parsed.data.reviewNote === undefined ? { reviewNote: null } : {}),
    },
    include: { category: true },
  });

  if (existing.sellerId && product.status !== existing.status) {
    await logSeller(prisma, {
      userId: existing.sellerId, scope: "listing", refKey: id, action: product.status, note: parsed.data.reviewNote, byAdmin: true,
    });
    if (decision || product.status === "suspended") {
      await notify(existing.sellerId, {
        type: "seller_update", what: "listing", name: product.name,
        status: decision ?? "suspended", note: parsed.data.reviewNote ?? undefined,
      });
    }
  }

  const email: EmailResult | null =
    decision && existing.seller
      ? await notifyListingDecision(existing.seller, product.name, decision, parsed.data.reviewNote)
      : null;

  return jsonOk({
    product: {
      ...productToDemo(product),
      stock: product.stock,
      status: product.status,
      reviewNote: product.reviewNote,
      sellerId: product.sellerId,
    },
    email,
  });
}

export async function DELETE(_req: Request, { params }: Params) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    await prisma.product.delete({ where: { id } });
  } catch {
    return jsonError("This product is on an order. Set it to draft instead.", 409);
  }
  return jsonOk({ ok: true });
}
