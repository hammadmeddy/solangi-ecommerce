import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { logSeller, sellerBusiness } from "@/lib/seller-business";
import { DOC_KINDS, SELLER_TYPES } from "@/lib/marketplace";

const MAX_BYTES = 2_000_000;
const MAX_FILES = 15;

const bodySchema = z.object({
  type: z.enum(SELLER_TYPES),
  kind: z.enum(DOC_KINDS),
  fileName: z.string().max(200),
  dataUrl: z.string().max(2_800_000),
});

/** The real file type from its first bytes; the name and declared type can say anything. */
function sniff(b: Buffer): string | null {
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/** Adds a document to one of the seller's business types. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const userId = gate.session.sub;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose a PDF or photo under 2 MB", 400);
  const input = parsed.data;

  const match = /^data:[\w.+/-]*;base64,([A-Za-z0-9+/=]+)$/.exec(input.dataUrl);
  const data = match ? Buffer.from(match[1], "base64") : null;
  const mime = data ? sniff(data) : null;
  if (!data || !mime || data.length > MAX_BYTES) return jsonError("Choose a PDF or photo (JPEG, PNG, WebP) under 2 MB", 400);

  const type = await prisma.sellerType.findUnique({
    where: { userId_type: { userId, type: input.type } },
    include: { _count: { select: { documents: true } } },
  });
  if (!type) return jsonError("Add this seller type first", 404);
  if (type.status === "pending" || type.status === "under_review") {
    return jsonError("Solangi is reviewing this type. You can change it after the decision.", 409);
  }
  if (type._count.documents >= MAX_FILES) return jsonError(`At most ${MAX_FILES} documents. Remove one first.`, 409);

  const fileName = input.fileName.replace(/[^\p{L}\p{N}. _()-]/gu, "").trim().slice(-100) || "document";
  await prisma.$transaction(async (tx) => {
    await tx.sellerDocument.create({
      data: { userId, sellerTypeId: type.id, kind: input.kind, fileName, mime, size: data.length, data },
    });
    if (type.status === "approved") await tx.sellerType.update({ where: { id: type.id }, data: { changedSince: true } });
    await logSeller(tx, { userId, scope: "type", refKey: input.type, action: "document_added", note: input.kind });
  });
  return jsonOk(await sellerBusiness(userId), { status: 201 });
}
