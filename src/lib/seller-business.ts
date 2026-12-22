import type { Prisma, SellerModel, SellerType } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  DEFAULT_MODEL,
  MODELS,
  MODEL_TYPES,
  SELLER_TYPES,
  isSellerType,
  modelFromMode,
  parseJson,
  type BusinessProfile,
  type ModelId,
  type ModelStatus,
  type SellerTypeId,
  type TypeStatus,
} from "@/lib/marketplace";
import { stockLabelFor } from "@/lib/listing-map";

type Tx = Prisma.TransactionClient;

export async function logSeller(
  tx: Tx,
  row: { userId: string; scope: "type" | "model" | "listing" | "payout" | "account" | "rank" | "campaign" | "settings"; refKey: string; action: string; note?: string | null; byAdmin?: boolean },
) {
  await tx.sellerHistory.create({
    data: { ...row, note: (row.note ?? "").slice(0, 180), byAdmin: row.byAdmin ?? false },
  });
}

/**
 * Gives an approved store its first seller type and model. Stores approved before types
 * existed are set up the first time they are used; for a new store this runs on approval.
 */
export async function ensureSellerDefaults(userId: string) {
  const store = await prisma.sellerStore.findUnique({ where: { userId }, include: { user: true } });
  if (!store || store.status !== "approved") return;
  if ((await prisma.sellerType.count({ where: { userId } })) > 0) return;

  const type: SellerTypeId = isSellerType(store.primaryType) ? store.primaryType : "retail";
  const profile: BusinessProfile = {
    storeName: store.name,
    description: store.bio,
    contactPhone: store.phone,
    contactEmail: store.user.email ?? "",
    ownerName: store.user.name,
    cnic: store.cnic ?? "",
    country: "Pakistan",
    city: store.city,
  };
  const model = DEFAULT_MODEL[type];
  const now = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      await tx.sellerType.create({
        data: { userId, type, status: "approved", profile: JSON.stringify(profile), submittedAt: store.appliedAt, reviewedAt: store.reviewedAt ?? now },
      });
      await tx.sellerModel.create({ data: { userId, model, status: "approved", reviewedAt: now } });
      await logSeller(tx, { userId, scope: "type", refKey: type, action: "approved", note: "Approved with the store" });
      await logSeller(tx, { userId, scope: "model", refKey: model, action: "approved", note: "Approved with the store" });

      // Listings from before models: file each one by the shop section it is in, and keep it on sale.
      const old = await tx.product.findMany({ where: { sellerId: userId, model: null }, select: { id: true, mode: true } });
      const used = new Set<ModelId>();
      for (const p of old) {
        const m = modelFromMode(p.mode);
        used.add(m);
        await tx.product.update({ where: { id: p.id }, data: { model: m } });
      }
      for (const m of used) {
        if (m === model) continue;
        const needs = MODEL_TYPES[m][0];
        if (needs !== type) {
          await tx.sellerType.upsert({
            where: { userId_type: { userId, type: needs } },
            update: {},
            create: { userId, type: needs, status: "approved", profile: JSON.stringify(profile), reviewedAt: now },
          });
        }
        await tx.sellerModel.create({ data: { userId, model: m, status: "approved", reviewedAt: now } });
      }
    });
  } catch (err) {
    // Two requests at once: the other one has just created the rows.
    if ((err as { code?: string }).code !== "P2002") throw err;
  }
}

/** Models the seller can sell under right now: approved, with an approved and switched-on type behind them. */
export async function liveModels(userId: string, tx: Tx = prisma): Promise<ModelId[]> {
  const [types, models] = await Promise.all([
    tx.sellerType.findMany({ where: { userId, status: "approved", active: true }, select: { type: true } }),
    tx.sellerModel.findMany({ where: { userId, status: "approved" }, select: { model: true } }),
  ]);
  const have = new Set(types.map((t) => t.type));
  const on = new Set(models.map((m) => m.model));
  return MODELS.filter((m) => on.has(m) && MODEL_TYPES[m].some((t) => have.has(t)));
}

/**
 * Takes listings off sale when their model stops being active, and puts back the ones it
 * had taken off when the model is active again. Call after any type or model change.
 */
export async function syncPausedListings(userId: string, tx: Tx) {
  const live = await liveModels(userId, tx);
  const off = MODELS.filter((m) => !live.includes(m));
  await tx.product.updateMany({
    where: { sellerId: userId, model: { in: off }, status: { in: ["active", "out"] } },
    data: { status: "paused" },
  });
  const back = await tx.product.findMany({
    where: { sellerId: userId, model: { in: live }, status: "paused" },
    select: { id: true, stock: true },
  });
  for (const p of back) {
    const status = p.stock > 0 ? "active" : "out";
    await tx.product.update({ where: { id: p.id }, data: { status, stockLabel: stockLabelFor(p.stock, status) } });
  }
  await tx.productOffer.updateMany({
    where: { product: { sellerId: userId }, model: { in: off }, status: "active" },
    data: { status: "paused" },
  });
  await tx.productOffer.updateMany({
    where: { product: { sellerId: userId }, model: { in: live }, status: "paused" },
    data: { status: "active" },
  });
}

type DocRow = { id: string; kind: string; fileName: string; mime: string; size: number; createdAt: Date };
/** Document fields to read; never the file itself, which can be large. */
export const DOC_SELECT = { id: true, kind: true, fileName: true, mime: true, size: true, createdAt: true } as const;

export function toClientType(row: SellerType & { documents: DocRow[] }) {
  return {
    id: row.id,
    type: row.type as SellerTypeId,
    status: row.status as TypeStatus,
    active: row.active,
    profile: parseJson<BusinessProfile>(row.profile, {}),
    checks: parseJson<Record<string, boolean>>(row.checks, {}),
    adminNote: row.adminNote,
    changedSince: row.changedSince,
    removalRequested: row.removalRequested,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    documents: row.documents.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
  };
}
export type ClientSellerType = ReturnType<typeof toClientType>;

export function toClientModel(row: SellerModel) {
  return {
    id: row.id,
    model: row.model as ModelId,
    status: row.status as ModelStatus,
    adminNote: row.adminNote,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}
export type ClientSellerModel = ReturnType<typeof toClientModel>;

/** Everything the seller's "Business types" and "Marketplace models" pages show. */
export async function sellerBusiness(userId: string) {
  const [types, models, live, history] = await Promise.all([
    prisma.sellerType.findMany({ where: { userId }, include: { documents: { select: DOC_SELECT, orderBy: { createdAt: "asc" } } } }),
    prisma.sellerModel.findMany({ where: { userId } }),
    liveModels(userId),
    prisma.sellerHistory.findMany({
      where: { userId, scope: { in: ["type", "model"] } },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
  ]);
  const order = (t: string) => SELLER_TYPES.indexOf(t as SellerTypeId);
  return {
    types: types.sort((a, b) => order(a.type) - order(b.type)).map(toClientType),
    models: models.map(toClientModel),
    liveModels: live,
    history: history.map((h) => ({
      id: h.id,
      scope: h.scope,
      refKey: h.refKey,
      action: h.action,
      note: h.note,
      byAdmin: h.byAdmin,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}
export type SellerBusiness = Awaited<ReturnType<typeof sellerBusiness>>;
