import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";

/** Counts a visit that came from a campaign link or banner. The page sends it once per visit. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await prisma.sellerCampaign.updateMany({
    where: { id: (await ctx.params).id, status: "approved" },
    data: { clicks: { increment: 1 } },
  });
  return jsonOk({ ok: true });
}
