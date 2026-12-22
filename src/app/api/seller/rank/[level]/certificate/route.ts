import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { pkDay, printPage } from "@/lib/print-doc";

export async function GET(_req: Request, ctx: { params: Promise<{ level: string }> }) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const level = Number((await ctx.params).level);
  const grant = Number.isInteger(level)
    ? await prisma.sellerRankGrant.findUnique({ where: { sellerId_level: { sellerId: gate.session.sub, level } } })
    : null;
  if (!grant || grant.status !== "approved") return jsonError("The certificate is ready once Solangi approves this rank", 409);
  const store = await prisma.sellerStore.findUniqueOrThrow({ where: { id: gate.storeId }, select: { name: true } });
  return printPage({
    title: "Certificate of Achievement",
    hero: ["This certificate is presented to", store.name, `for reaching the rank of ${grant.rankName}`, "on Solangi Ecommerce"],
    facts: [["Date", pkDay(grant.decidedAt ?? grant.createdAt)], ["Certificate no.", `SR-${grant.id.slice(-8).toUpperCase()}`]],
  });
}
