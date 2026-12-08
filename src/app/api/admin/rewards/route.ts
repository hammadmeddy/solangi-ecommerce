import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { coinSettings } from "@/lib/coins";

async function snapshot() {
  const [settings, ranks, grants, totals, grantTotals, members] = await Promise.all([
    coinSettings(),
    prisma.rankLevel.findMany({ orderBy: { level: "asc" } }),
    prisma.rewardGrant.findMany({
      orderBy: { createdAt: "desc" },
      take: 300,
      include: { user: { select: { name: true, phone: true } } },
    }),
    prisma.user.aggregate({ _sum: { coinBalance: true, coinsEarnedTotal: true } }),
    prisma.rewardGrant.aggregate({
      where: { status: { in: ["approved", "completed"] } },
      _sum: { amountPkr: true },
      _count: true,
    }),
    prisma.user.groupBy({ by: ["rankLevel"], _count: { _all: true } }),
  ]);
  const pendingRewards = grants.filter((g) => g.status === "pending").length;
  const { coinValuePaisa, ...rest } = settings;
  return {
    settings: { ...rest, coinValuePkr: coinValuePaisa / 100 },
    ranks,
    grants: grants.map((g) => ({
      id: g.id,
      level: g.level,
      rankName: g.rankName,
      amountPkr: g.amountPkr,
      gift: g.gift,
      status: g.status,
      adminNote: g.adminNote,
      createdAt: g.createdAt.toISOString(),
      decidedAt: g.decidedAt?.toISOString() ?? null,
      customer: { id: g.userId, name: g.user.name, phone: g.user.phone },
    })),
    totals: {
      coinsOutstanding: totals._sum.coinBalance ?? 0,
      coinsEverEarned: totals._sum.coinsEarnedTotal ?? 0,
      rewardsPaidPkr: grantTotals._sum.amountPkr ?? 0,
      rewardsPaid: grantTotals._count,
      pendingRewards,
      membersByLevel: Object.fromEntries(members.map((m) => [m.rankLevel, m._count._all])),
    },
  };
}

export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  return jsonOk(await snapshot());
}

const rankSchema = z.object({
  level: z.number().int().min(1).max(5),
  name: z.string().trim().min(1).max(40),
  nameUr: z.string().trim().max(40).default(""),
  coinsRequired: z.number().int().min(1).max(100_000_000),
  rewardPkr: z.number().int().min(0).max(10_000_000),
  giftReward: z.string().trim().max(120).default(""),
  perks: z.string().trim().max(240).default(""),
  active: z.boolean().default(true),
});

const patchSchema = z.object({
  settings: z
    .object({
      coinSharePct: z.number().int().min(0).max(100),
      /** Decimal rupees, e.g. 0.5; stored as paisa */
      coinValuePkr: z.number().min(0.01).max(1000),
      coinMaxRedeemPct: z.number().int().min(0).max(100),
      referrerCoins: z.number().int().min(0).max(1_000_000),
      refereeCoins: z.number().int().min(0).max(1_000_000),
      minCoinWithdrawal: z.number().int().min(1).max(100_000_000),
    })
    .partial()
    .optional(),
  ranks: z.array(rankSchema).min(1).max(5).optional(),
});

/**
 * Coin rules and the five IMDAD FIVE levels. Changes apply to future events;
 * ranks and rewards already reached are kept.
 */
export async function PATCH(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the reward settings", 400);
  const { settings, ranks } = parsed.data;

  if (ranks) {
    const sorted = [...ranks].sort((a, b) => a.level - b.level);
    if (new Set(sorted.map((r) => r.level)).size !== sorted.length) return jsonError("Each level can appear once", 400);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].coinsRequired <= sorted[i - 1].coinsRequired) {
        return jsonError("Each level must need more coins than the one before it", 400);
      }
    }
  }

  await prisma.$transaction(async (tx) => {
    if (settings && Object.keys(settings).length) {
      const { coinValuePkr, ...rest } = settings;
      const data = {
        ...rest,
        ...(coinValuePkr !== undefined ? { coinValuePaisa: Math.round(coinValuePkr * 100) } : {}),
      };
      await tx.siteSetting.upsert({ where: { id: "solo" }, update: data, create: { id: "solo", ...data } });
    }
    for (const r of ranks ?? []) {
      await tx.rankLevel.upsert({ where: { level: r.level }, update: r, create: r });
    }
  });
  return jsonOk(await snapshot());
}
