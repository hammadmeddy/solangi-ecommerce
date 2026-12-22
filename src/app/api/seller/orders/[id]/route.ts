import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { acceptHours, SELLER_ORDER_INCLUDE, toSellerOrder } from "@/lib/seller-orders";
import { orderActionSchema, sellerOrderAction } from "@/lib/seller-order-actions";
import { OrderError } from "@/lib/order-map";
import { toClientEvent } from "@/lib/order-events";

type Ctx = { params: Promise<{ id: string }> };

/** One order with its history. Other sellers' steps are left out. */
export async function GET(_req: Request, ctx: Ctx) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  const order = await prisma.order.findFirst({
    where: { publicId: (await ctx.params).id, items: { some: { sellerId } } },
    include: {
      ...SELLER_ORDER_INCLUDE,
      events: { where: { OR: [{ sellerId: null, internal: false }, { sellerId }] }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!order) return jsonError("Order not found", 404);
  return jsonOk({ order: toSellerOrder(order, sellerId, await acceptHours()), events: order.events.map(toClientEvent) });
}

/** A seller accepts, rejects, packs, ships… their own lines of an order. */
export async function PATCH(req: Request, ctx: Ctx) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const parsed = orderActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Unknown step for this order", 400);
  try {
    return jsonOk({ order: await sellerOrderAction(gate.session.sub, (await ctx.params).id, parsed.data) });
  } catch (err) {
    if (err instanceof OrderError) return jsonError(err.message, err.message === "Order not found" ? 404 : 409);
    console.error(err);
    return jsonError("Could not update the order", 500);
  }
}
