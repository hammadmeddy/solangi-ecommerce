import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { clearCampaign } from "@/lib/campaigns";
import { refreshHomepage } from "@/lib/home-cache";
import { logSeller } from "@/lib/seller-business";

/** The seller ends their own campaign early. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const c = await prisma.sellerCampaign.findFirst({ where: { id: (await ctx.params).id, sellerId: gate.session.sub } });
  if (!c) return jsonError("Campaign not found", 404);
  if (c.status !== "approved" && c.status !== "pending") return jsonError("This campaign has already ended", 409);
  await prisma.$transaction(async (tx) => {
    await tx.sellerCampaign.update({ where: { id: c.id }, data: { status: "ended" } });
    await clearCampaign(c, tx);
    await logSeller(tx, { userId: c.sellerId, scope: "campaign", refKey: c.id, action: "ended", note: c.name });
  });
  refreshHomepage();
  return jsonOk({ ok: true });
}
