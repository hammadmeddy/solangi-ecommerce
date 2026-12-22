import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { acceptHours, SELLER_ORDER_INCLUDE, toSellerOrder } from "@/lib/seller-orders";
import { sellerOrderAction } from "@/lib/seller-order-actions";
import { OrderError } from "@/lib/order-map";

/** Orders that contain at least one of this seller's products (their lines only). */
export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  const [orders, hours] = await Promise.all([
    prisma.order.findMany({
      where: { items: { some: { sellerId } } },
      include: SELLER_ORDER_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    acceptHours(),
  ]);
  return jsonOk({ orders: orders.map((o) => toSellerOrder(o, sellerId, hours)) });
}

const bulkSchema = z.object({
  action: z.enum(["accept", "pack", "ready"]),
  ids: z.array(z.string().max(40)).min(1).max(50),
});

/** The same step on several orders. Each one is checked on its own; problems come back by order. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const parsed = bulkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose up to 50 orders", 400);
  const orders = [];
  const problems: { id: string; error: string }[] = [];
  for (const id of new Set(parsed.data.ids)) {
    try {
      orders.push(await sellerOrderAction(gate.session.sub, id, { action: parsed.data.action }));
    } catch (err) {
      if (!(err instanceof OrderError)) throw err;
      problems.push({ id, error: err.message });
    }
  }
  return jsonOk({ orders, problems });
}
