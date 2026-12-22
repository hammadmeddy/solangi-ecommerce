import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { rankBudget, updateRanks } from "@/lib/seller-ranks";
import { logSeller } from "@/lib/seller-business";
import { notify } from "@/lib/notify";

export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const { levels, rows } = await updateRanks();
  const [grants, budget] = await Promise.all([
    prisma.sellerRankGrant.findMany({
      orderBy: { createdAt: "desc" },
      take: 300,
      include: { seller: { select: { phone: true, store: { select: { name: true } } } } },
    }),
    rankBudget(),
  ]);
  return jsonOk({
    levels,
    budget,
    sellers: rows.sort((a, b) => b.salesPkr - a.salesPkr),
    grants: grants.map(({ seller, ...g }) => ({ ...g, store: seller.store?.name ?? "", phone: seller.phone })),
  });
}

const note = z.string().trim().max(180);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), id: z.string(), giftCostPkr: z.number().int().min(0).max(10_000_000).default(0), note: note.optional() }),
  z.object({ action: z.literal("reject"), id: z.string(), note: note.min(3) }),
  z.object({ action: z.literal("gift"), id: z.string(), giftStatus: z.enum(["preparing", "sent", "delivered"]), note: note.optional() }),
  z.object({
    action: z.literal("level"),
    level: z.number().int().min(1).max(5),
    targetPkr: z.number().int().positive(),
    rewardPkr: z.number().int().min(0),
    gift: note,
    benefits: note,
    active: z.boolean(),
  }),
  z.object({ action: z.literal("correct"), sellerId: z.string(), rankAdjustPkr: z.number().int().min(-1_000_000_000).max(1_000_000_000), note: note.min(3) }),
  z.object({ action: z.literal("freeze"), sellerId: z.string(), frozen: z.boolean(), note: note.min(3) }),
]);

export async function PATCH(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check the values, and give a reason where one is needed", 400);
  const v = parsed.data;

  if (v.action === "level") {
    const { action: _a, level, ...data } = v;
    await prisma.sellerRankLevel.update({ where: { level }, data });
    return jsonOk({ ok: true });
  }
  if (v.action === "correct" || v.action === "freeze") {
    const done = await prisma.sellerStore.updateMany({
      where: { userId: v.sellerId },
      data: v.action === "correct" ? { rankAdjustPkr: v.rankAdjustPkr } : { rankFrozen: v.frozen },
    });
    if (!done.count) return jsonError("Seller not found", 404);
    await logSeller(prisma, {
      userId: v.sellerId, scope: "rank", refKey: "seller", byAdmin: true,
      action: v.action === "correct" ? "corrected" : v.frozen ? "frozen" : "unfrozen",
      note: v.action === "correct" ? `${v.rankAdjustPkr}: ${v.note}` : v.note,
    });
    return jsonOk({ ok: true });
  }

  const grant = await prisma.sellerRankGrant.findUnique({ where: { id: v.id } });
  if (!grant) return jsonError("Reward not found", 404);
  if (v.action === "gift") {
    if (grant.status !== "approved" || !grant.gift) return jsonError("Approve the reward first", 409);
    await prisma.sellerRankGrant.update({ where: { id: grant.id }, data: { giftStatus: v.giftStatus, ...(v.note ? { note: v.note } : {}) } });
    await logSeller(prisma, { userId: grant.sellerId, scope: "rank", refKey: String(grant.level), action: `gift_${v.giftStatus}`, note: v.note, byAdmin: true });
    await notify(grant.sellerId, { type: "seller_update", what: "rank", name: grant.rankName, status: `gift_${v.giftStatus}`, note: v.note });
    return jsonOk({ ok: true });
  }

  const status = v.action === "approve" ? "approved" : "rejected";
  const problem = await prisma.$transaction(async (tx) => {
    // One approval at a time, so two can't share the last of the budget.
    await tx.$executeRaw`UPDATE SiteSetting SET sellerRewardPct = sellerRewardPct WHERE id = 'solo'`;
    if (v.action === "approve") {
      const { leftPkr } = await rankBudget(tx);
      const cost = grant.amountPkr + v.giftCostPkr;
      if (cost > 0 && cost > leftPkr) {
        return `This reward costs Rs ${cost.toLocaleString("en-PK")} and the reward budget has Rs ${Math.max(0, leftPkr).toLocaleString("en-PK")} left. It stays pending until there is enough.`;
      }
    }
    const moved = await tx.sellerRankGrant.updateMany({
      where: { id: grant.id, status: "pending" },
      data: {
        status,
        note: v.note ?? "",
        decidedAt: new Date(),
        ...(v.action === "approve" ? { giftCostPkr: v.giftCostPkr, giftStatus: grant.gift ? "preparing" : "" } : {}),
      },
    });
    if (moved.count !== 1) return "This reward has already been decided";
    if (v.action === "approve" && grant.amountPkr > 0) {
      await tx.sellerAdjustment.create({
        data: { sellerId: grant.sellerId, amountPkr: grant.amountPkr, kind: "rank_reward", note: `${grant.rankName} reward`, createdById: gate.session.sub },
      });
    }
    await logSeller(tx, { userId: grant.sellerId, scope: "rank", refKey: String(grant.level), action: status, note: v.note, byAdmin: true });
    return null;
  }, { timeout: 15_000 });
  if (problem) return jsonError(problem, 409);
  await notify(grant.sellerId, { type: "seller_update", what: "rank", name: grant.rankName, status, note: v.note, amountPkr: grant.amountPkr || undefined });
  return jsonOk({ ok: true });
}
