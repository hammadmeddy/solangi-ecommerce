import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { postWallet } from "@/lib/wallet";
import { notify } from "@/lib/notify";

const bodySchema = z.object({
  action: z.enum(["approve", "deliver", "reject"]),
  note: z.string().trim().max(500).optional(),
});

/**
 * Rank reward distribution:
 * pending → approve: cash goes to the wallet; done, or "approved" while a gift is still to send
 * approved → deliver: gift handed over, completed
 * pending → reject: no reward (reason required). The rank itself is kept.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid reward update", 400);
  const { action, note } = parsed.data;
  if (action === "reject" && !note) return jsonError("Give a reason", 400);

  const { id } = await ctx.params;
  const grant = await prisma.rewardGrant.findUnique({ where: { id } });
  if (!grant) return jsonError("Reward not found", 404);
  const from = action === "deliver" ? "approved" : "pending";
  if (grant.status !== from) return jsonError(`This reward is already ${grant.status}`, 409);

  const hasGift = grant.gift.trim() !== "";
  const status = action === "reject" ? "rejected" : action === "deliver" ? "completed" : hasGift ? "approved" : "completed";

  const updated = await prisma.$transaction(async (tx) => {
    const moved = await tx.rewardGrant.updateMany({
      where: { id, status: from },
      data: { status, decidedAt: new Date(), ...(note !== undefined ? { adminNote: note } : {}) },
    });
    if (moved.count !== 1) return null;
    if (action === "approve" && grant.amountPkr > 0) {
      await postWallet(tx, {
        userId: grant.userId,
        amountPkr: grant.amountPkr,
        kind: "rank_reward",
        note: `${grant.rankName} reward`,
        createdById: gate.session.sub,
      });
    }
    return tx.rewardGrant.findUniqueOrThrow({ where: { id } });
  });
  if (!updated) return jsonError("This reward was just updated. Refresh and try again.", 409);

  await notify(grant.userId, {
    type: "reward_update",
    level: grant.level,
    name: grant.rankName,
    status,
    rewardPkr: grant.amountPkr,
    gift: grant.gift || undefined,
    note: note || undefined,
  });
  return jsonOk({ reward: { id: updated.id, status: updated.status } });
}
