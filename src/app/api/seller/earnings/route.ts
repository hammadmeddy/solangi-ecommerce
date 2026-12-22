import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { sellerBalances } from "@/lib/earnings";
import type { SellerEarnings } from "@/lib/seller";

/** The balances the dashboard shows; the wallet page has the details. */
export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const sellerId = gate.session.sub;
  const [balances, store] = await Promise.all([
    sellerBalances([sellerId]),
    prisma.sellerStore.findUniqueOrThrow({ where: { userId: sellerId }, select: { commissionPct: true } }),
  ]);
  const earnings: SellerEarnings = { ...balances.get(sellerId)!, commissionPct: store.commissionPct };
  return jsonOk({ earnings });
}
