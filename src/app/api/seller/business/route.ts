import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { ensureSellerDefaults, logSeller, sellerBusiness, syncPausedListings } from "@/lib/seller-business";
import { missingFor, parseJson, PROFILE_FIELDS, SELLER_TYPES, type BusinessProfile } from "@/lib/marketplace";

export async function GET() {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  await ensureSellerDefaults(gate.session.sub);
  return jsonOk(await sellerBusiness(gate.session.sub));
}

const profileSchema = z.object({
  ...(Object.fromEntries(PROFILE_FIELDS.map((f) => [f, z.string().trim().max(500).optional()])) as Record<
    (typeof PROFILE_FIELDS)[number],
    z.ZodOptional<z.ZodString>
  >),
  cnic: z.union([z.literal(""), z.string().regex(/^\d{5}-?\d{7}-?\d$/)]).optional(),
  contactEmail: z.union([z.literal(""), z.email()]).optional(),
  ownerEmail: z.union([z.literal(""), z.email()]).optional(),
  mapUrl: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(500)]).optional(),
  categories: z.array(z.string().max(40)).max(18).optional(),
});

const bodySchema = z.object({
  type: z.enum(SELLER_TYPES),
  action: z.enum(["add", "save", "submit", "activate", "deactivate", "request_removal", "cancel_removal"]),
  profile: profileSchema.optional(),
});

/** Everything a seller can do with one of their business types. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const userId = gate.session.sub;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[1];
    return jsonError(field ? `Check this field: ${String(field)}` : "Check the business information", 400);
  }
  const { type, action } = parsed.data;
  await ensureSellerDefaults(userId);
  const row = await prisma.sellerType.findUnique({
    where: { userId_type: { userId, type } },
    include: { documents: { select: { kind: true } } },
  });
  if (!row && action !== "add") return jsonError("Add this seller type first", 404);
  const profile: BusinessProfile = { ...parseJson<BusinessProfile>(row?.profile, {}), ...parsed.data.profile };
  const log = { userId, scope: "type" as const, refKey: type };

  switch (action) {
    case "add": {
      if (row) return jsonError("You already have this seller type", 409);
      // Start from what the seller has already told us about another type.
      const other = await prisma.sellerType.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } });
      await prisma.$transaction(async (tx) => {
        await tx.sellerType.create({ data: { userId, type, profile: other?.profile ?? "{}" } });
        await logSeller(tx, { ...log, action: "draft" });
      });
      break;
    }
    case "save":
    case "submit": {
      if (row!.status === "pending" || row!.status === "under_review") {
        return jsonError("Solangi is reviewing this type. You can change it after the decision.", 409);
      }
      const approved = row!.status === "approved";
      if (action === "submit" && approved) return jsonError("This type is already approved", 409);
      if (action === "submit" || approved) {
        // An approved type can't be saved without what it was approved on. Stores approved before
        // documents existed may still be missing theirs, so documents are only needed to submit.
        const miss = missingFor(type, profile, row!.documents.map((d) => d.kind));
        if (action === "submit" && (miss.fields.length || miss.categories || miss.docs.length)) {
          return jsonError("Fill in the required information and documents first", 400);
        }
        const before = parseJson<BusinessProfile>(row!.profile, {});
        const cleared = miss.fields.filter((f) => before[f]?.trim());
        if (approved && cleared.length) return jsonError("Required information can't be left empty", 400);
      }
      const json = JSON.stringify(profile);
      const changed = json !== row!.profile;
      await prisma.$transaction(async (tx) => {
        await tx.sellerType.update({
          where: { id: row!.id },
          data: {
            profile: json,
            ...(action === "submit" ? { status: "pending", submittedAt: new Date() } : {}),
            ...(approved && changed ? { changedSince: true } : {}),
          },
        });
        if (action === "submit") await logSeller(tx, { ...log, action: "pending" });
        else if (changed) await logSeller(tx, { ...log, action: "edited" });
      });
      break;
    }
    case "activate":
    case "deactivate": {
      if (row!.status !== "approved") return jsonError("Only an approved type can be switched on or off", 409);
      const active = action === "activate";
      if (row!.active === active) break;
      await prisma.$transaction(async (tx) => {
        await tx.sellerType.update({ where: { id: row!.id }, data: { active } });
        await logSeller(tx, { ...log, action: active ? "activated" : "deactivated" });
        await syncPausedListings(userId, tx);
      });
      break;
    }
    case "request_removal":
    case "cancel_removal": {
      const removalRequested = action === "request_removal";
      await prisma.$transaction(async (tx) => {
        await tx.sellerType.update({ where: { id: row!.id }, data: { removalRequested } });
        await logSeller(tx, { ...log, action: removalRequested ? "removal_requested" : "removal_cancelled" });
      });
      break;
    }
  }
  return jsonOk(await sellerBusiness(userId));
}
