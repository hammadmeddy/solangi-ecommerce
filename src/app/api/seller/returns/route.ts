import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { sellerReturn, sellerReturnInclude } from "@/lib/seller-returns";

/** Returns on orders that hold this seller's products. */
export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const id = gate.session.sub;
  const rows = await prisma.returnRequest.findMany({
    where: { order: { items: { some: { sellerId: id, itemStatus: { not: "cancelled" } } } } },
    include: sellerReturnInclude(id),
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  return jsonOk({ returns: rows.map(sellerReturn) });
}
