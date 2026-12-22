import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { returnDeadline, returnWindowDays } from "@/lib/order-map";
import { RETURN_REASONS, toClientReturn } from "@/lib/returns";
import { saveImageUpload } from "@/lib/uploads";
import { logOrder } from "@/lib/order-events";
import { notify } from "@/lib/notify";
import { logActivity } from "@/lib/activity";

const ORDER_FIELDS = { select: { publicId: true, totalPkr: true, summary: true } } as const;

export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const rows = await prisma.returnRequest.findMany({
    where: { userId: session.sub },
    include: { order: ORDER_FIELDS },
    orderBy: { createdAt: "desc" },
  });
  return jsonOk({ returns: rows.map(toClientReturn) });
}

const createSchema = z.object({
  order: z.string().min(1).max(40),
  reason: z.enum(RETURN_REASONS),
  details: z.string().trim().min(10).max(1000),
  /** What the customer would like: money back or the same item again */
  wants: z.enum(["refund", "replacement"]).optional(),
  imageDataUrl: z.string().max(2_200_000).optional(),
});

/** A customer asks to return a delivered order within the return window. */
export async function POST(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return jsonError("Pick a reason and describe the problem (at least 10 characters)", 400);
  }

  const order = await prisma.order.findFirst({
    where: { publicId: parsed.data.order, userId: session.sub },
    include: { returns: true, items: { select: { sellerId: true, itemStatus: true } } },
  });
  if (!order) return jsonError("Order not found", 404);
  const deadline = returnDeadline(order, await returnWindowDays());
  if (!deadline) return jsonError("Only delivered orders can be returned", 409);
  if (deadline <= new Date()) return jsonError("The return window for this order has closed", 409);
  if (order.returns.length) return jsonError("A return was already requested for this order", 409);

  let imageUrl: string | null = null;
  if (parsed.data.imageDataUrl) {
    try {
      imageUrl = await saveImageUpload("return", order.publicId, parsed.data.imageDataUrl);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : "Could not save the photo", 400);
    }
  }

  const created = await prisma.returnRequest.create({
    data: {
      orderId: order.id,
      userId: session.sub,
      reason: parsed.data.reason,
      details: parsed.data.details,
      imageUrl,
      refundPkr: order.totalPkr,
      wants: parsed.data.wants ?? "refund",
    },
    include: { order: ORDER_FIELDS },
  });
  await logOrder({ orderId: order.id, action: "return_requested", actorRole: "customer", actorId: session.sub, note: parsed.data.reason });
  for (const sellerId of new Set(order.items.filter((i) => i.itemStatus !== "cancelled").map((i) => i.sellerId))) {
    await notify(sellerId, { type: "seller_update", what: "return", name: order.publicId, status: "requested" });
  }
  await logActivity(session.sub, "return_requested", order.publicId, req);
  return jsonOk({ return: toClientReturn(created) });
}
