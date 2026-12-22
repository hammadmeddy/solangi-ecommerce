import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { CHECKS, parseJson } from "@/lib/marketplace";
import { notify } from "@/lib/notify";
import { DOC_SELECT, logSeller, syncPausedListings, toClientModel, toClientType } from "@/lib/seller-business";

const WAITING_TYPE = {
  OR: [{ status: { in: ["pending", "under_review"] } }, { removalRequested: true }, { changedSince: true }],
};

/** ?view=waiting (default): stores with something to decide. ?view=all: every store with types. */
export async function GET(req: Request) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;
  const all = new URL(req.url).searchParams.get("view") === "all";

  const users = await prisma.user.findMany({
    where: all
      ? { sellerTypes: { some: {} } }
      : { OR: [{ sellerTypes: { some: WAITING_TYPE } }, { sellerModels: { some: { status: "pending" } } }] },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      store: { select: { name: true, status: true } },
      sellerTypes: { include: { documents: { select: DOC_SELECT, orderBy: { createdAt: "asc" } } }, orderBy: { createdAt: "asc" } },
      sellerModels: true,
      sellerHistory: { where: { scope: { in: ["type", "model"] } }, orderBy: { createdAt: "desc" }, take: 20 },
    },
    take: 200,
  });
  return jsonOk({
    sellers: users.map((u) => ({
      id: u.id,
      name: u.name,
      phone: u.phone,
      email: u.email,
      store: u.store,
      types: u.sellerTypes.map(toClientType),
      models: u.sellerModels.map(toClientModel),
      history: u.sellerHistory.map((h) => ({
        id: h.id, scope: h.scope, refKey: h.refKey, action: h.action, note: h.note, byAdmin: h.byAdmin, createdAt: h.createdAt.toISOString(),
      })),
    })),
  });
}

const note = z.string().trim().max(180).optional();
const bodySchema = z.discriminatedUnion("scope", [
  z.object({
    scope: z.literal("type"),
    id: z.string(),
    action: z.enum(["review", "approve", "reject", "info", "remove", "keep", "checks", "seen"]),
    note,
    checks: z.partialRecord(z.enum(CHECKS), z.boolean()).optional(),
  }),
  z.object({ scope: z.literal("model"), id: z.string(), action: z.enum(["approve", "reject", "suspend"]), note }),
]);

const TYPE_NAME: Record<string, string> = {
  retail: "Retail", wholesale: "Wholesale", individual: "Individual", service: "Service provider", manufacturer: "Manufacturer / brand owner",
};

/** The admin's decisions on seller types and marketplace models. */
export async function PATCH(req: Request) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid action", 400);
  const body = parsed.data;
  if (["reject", "info", "suspend"].includes(body.action) && !body.note) {
    return jsonError("Tell the seller why", 400);
  }
  const now = new Date();

  if (body.scope === "type") {
    const row = await prisma.sellerType.findUnique({ where: { id: body.id } });
    if (!row) return jsonError("Seller type not found", 404);
    const log = { userId: row.userId, scope: "type" as const, refKey: row.type, note: body.note, byAdmin: true };

    if (body.action === "checks") {
      const checks = { ...parseJson<Record<string, boolean>>(row.checks, {}), ...body.checks };
      await prisma.sellerType.update({ where: { id: row.id }, data: { checks: JSON.stringify(checks) } });
      return jsonOk({ ok: true });
    }
    if (body.action === "seen") {
      await prisma.sellerType.update({ where: { id: row.id }, data: { changedSince: false } });
      return jsonOk({ ok: true });
    }
    if (body.action === "keep") {
      await prisma.$transaction(async (tx) => {
        await tx.sellerType.update({ where: { id: row.id }, data: { removalRequested: false } });
        await logSeller(tx, { ...log, action: "removal_declined" });
      });
      return jsonOk({ ok: true });
    }
    if (body.action === "remove") {
      if (!row.removalRequested) return jsonError("The seller hasn't asked to remove this type", 409);
      await prisma.$transaction(async (tx) => {
        await tx.sellerType.delete({ where: { id: row.id } });
        await logSeller(tx, { ...log, action: "removed" });
        await syncPausedListings(row.userId, tx);
      });
      await notify(row.userId, { type: "seller_update", what: "type", name: TYPE_NAME[row.type], status: "removed" });
      return jsonOk({ ok: true });
    }
    if (row.status === "draft") return jsonError("The seller hasn't sent this type for approval yet", 409);
    const status = { review: "under_review", approve: "approved", reject: "rejected", info: "info_required" }[body.action];
    if (body.action === "review" && row.status !== "pending") return jsonError("This type isn't waiting for review", 409);
    await prisma.$transaction(async (tx) => {
      await tx.sellerType.update({
        where: { id: row.id },
        data: {
          status,
          adminNote: body.note ?? null,
          ...(body.action === "review" ? {} : { reviewedAt: now, changedSince: false }),
        },
      });
      await logSeller(tx, { ...log, action: status });
      await syncPausedListings(row.userId, tx);
    });
    if (status !== row.status) {
      await notify(row.userId, { type: "seller_update", what: "type", name: TYPE_NAME[row.type], status, note: body.note });
    }
    return jsonOk({ ok: true });
  }

  const row = await prisma.sellerModel.findUnique({ where: { id: body.id } });
  if (!row) return jsonError("Marketplace model not found", 404);
  if (row.status === "inactive" && body.action === "approve") {
    return jsonError("The seller switched this model off. Only they can switch it on.", 409);
  }
  const status = { approve: "approved", reject: "rejected", suspend: "suspended" }[body.action];
  await prisma.$transaction(async (tx) => {
    await tx.sellerModel.update({ where: { id: row.id }, data: { status, adminNote: body.note ?? null, reviewedAt: now } });
    await logSeller(tx, { userId: row.userId, scope: "model", refKey: row.model, action: status, note: body.note, byAdmin: true });
    await syncPausedListings(row.userId, tx);
  });
  if (status !== row.status) {
    await notify(row.userId, { type: "seller_update", what: "model", name: row.model.toUpperCase(), status, note: body.note });
  }
  return jsonOk({ ok: true });
}
