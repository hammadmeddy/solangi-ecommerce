import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { ensureSellerDefaults, logSeller, sellerBusiness, syncPausedListings } from "@/lib/seller-business";
import { MODEL_TYPES, MODELS } from "@/lib/marketplace";

const bodySchema = z.object({ model: z.enum(MODELS), action: z.enum(["request", "deactivate", "activate"]) });

/** Ask for a marketplace model, or switch an approved one off and on. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const userId = gate.session.sub;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose a marketplace model", 400);
  const { model, action } = parsed.data;
  await ensureSellerDefaults(userId);
  const row = await prisma.sellerModel.findUnique({ where: { userId_model: { userId, model } } });

  let status: string;
  if (action === "request") {
    if (row && row.status !== "rejected") return jsonError("You have already asked for this model", 409);
    const type = await prisma.sellerType.count({
      where: { userId, status: "approved", active: true, type: { in: [...MODEL_TYPES[model]] } },
    });
    if (!type) return jsonError("This model needs an approved seller type first", 409);
    status = "pending";
  } else if (action === "deactivate") {
    if (row?.status !== "approved") return jsonError("This model isn't active", 409);
    status = "inactive";
  } else {
    if (row?.status !== "inactive") return jsonError("This model can't be switched on", 409);
    status = "approved";
  }
  await prisma.$transaction(async (tx) => {
    await tx.sellerModel.upsert({
      where: { userId_model: { userId, model } },
      create: { userId, model, status },
      update: { status, ...(status === "pending" ? { adminNote: null } : {}) },
    });
    await logSeller(tx, {
      userId,
      scope: "model",
      refKey: model,
      action: action === "request" ? "pending" : action === "activate" ? "activated" : "deactivated",
    });
    await syncPausedListings(userId, tx);
  });
  return jsonOk(await sellerBusiness(userId));
}
