import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { pkDay, printPage } from "@/lib/print-doc";

/** Printable certificate for a rank the customer reached, once its reward is confirmed. */
export async function GET(_req: Request, ctx: { params: Promise<{ level: string }> }) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const level = Number((await ctx.params).level);
  const grant = Number.isInteger(level)
    ? await prisma.rewardGrant.findUnique({
        where: { userId_level: { userId: session.sub, level } },
        include: { user: { select: { name: true } } },
      })
    : null;
  if (!grant) return jsonError("You haven't reached this rank yet", 404);
  if (grant.status !== "approved" && grant.status !== "completed") {
    return jsonError("The certificate is ready once Solangi approves this rank", 409);
  }
  return printPage({
    title: "Certificate of Membership",
    hero: ["This certificate is presented to", grant.user.name, `for reaching the rank of ${grant.rankName}`, "on Solangi Ecommerce"],
    facts: [["Date", pkDay(grant.createdAt)], ["Certificate no.", `CR-${grant.id.slice(-8).toUpperCase()}`]],
  });
}
