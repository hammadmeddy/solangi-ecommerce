import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";

/** Counts a product page view, for the seller's listing statistics. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  // Raw SQL so that a view does not change updatedAt, which lists are sorted by.
  await prisma.$executeRaw`UPDATE Product SET views = views + 1 WHERE id = ${id} AND status = 'active'`;
  return jsonOk({ ok: true });
}
