import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { sellerReturn, sellerReturnInclude } from "@/lib/seller-returns";
import { logOrder } from "@/lib/order-events";
import { lockOrder, restockLines } from "@/lib/order-map";
import { saveImageUpload } from "@/lib/uploads";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("answer"),
    answer: z.enum(["accept", "dispute"]),
    message: z.string().trim().max(1000).default(""),
    imageDataUrl: z.string().max(2_200_000).optional(),
  }),
  z.object({ action: z.literal("received"), condition: z.enum(["resellable", "damaged"]) }),
]);

/** The seller's answer (Solangi decides), and the state the goods came back in. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check your answer", 400);
  const input = parsed.data;
  const where = {
    id: (await ctx.params).id,
    order: { items: { some: { sellerId, itemStatus: { not: "cancelled" } } } },
  };
  const row = await prisma.returnRequest.findFirst({ where, include: sellerReturnInclude(sellerId) });
  if (!row) return jsonError("Return not found", 404);
  const key = { returnId_sellerId: { returnId: row.id, sellerId } };

  if (input.action === "answer") {
    if (row.status !== "requested") return jsonError("Solangi has already decided this return", 409);
    if (input.answer === "dispute" && input.message.length < 10) return jsonError("Explain why you don't agree (at least 10 characters)", 400);
    let imageUrl: string | undefined;
    if (input.imageDataUrl) {
      try {
        imageUrl = await saveImageUpload("return", `${row.order.publicId}-seller`, input.imageDataUrl);
      } catch (err) {
        return jsonError(err instanceof Error ? err.message : "Could not save the photo", 400);
      }
    }
    const data = { answer: input.answer, message: input.message, ...(imageUrl ? { imageUrl } : {}) };
    await prisma.returnResponse.upsert({ where: key, update: data, create: { returnId: row.id, sellerId, ...data } });
    await logOrder({ orderId: row.orderId, sellerId, action: "return_answered", actorRole: "seller", actorId: sellerId, note: input.answer });
  } else {
    if (!["approved", "refunded", "replaced"].includes(row.status)) return jsonError("Wait until Solangi approves the return", 409);
    const done = await prisma.$transaction(async (tx) => {
      await lockOrder(row.orderId, tx);
      const current = await tx.returnResponse.findUnique({ where: key });
      if (current?.receivedAt) return false;
      const data = { condition: input.condition, receivedAt: new Date() };
      await tx.returnResponse.upsert({ where: key, update: data, create: { returnId: row.id, sellerId, ...data } });
      // Good items go back on sale; damaged ones don't.
      if (input.condition === "resellable") await restockLines(row.order.items, tx);
      await logOrder({ orderId: row.orderId, sellerId, action: "return_received", actorRole: "seller", actorId: sellerId, note: input.condition }, tx);
      return true;
    });
    if (!done) return jsonError("You have already recorded this", 409);
  }
  const fresh = await prisma.returnRequest.findUniqueOrThrow({ where: { id: row.id }, include: sellerReturnInclude(sellerId) });
  return jsonOk({ return: sellerReturn(fresh) });
}
