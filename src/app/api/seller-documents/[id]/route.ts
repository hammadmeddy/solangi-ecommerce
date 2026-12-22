import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller, requireRoles } from "@/lib/api-auth";
import { logSeller, sellerBusiness } from "@/lib/seller-business";

type Ctx = { params: Promise<{ id: string }> };

/** Opens a document. Only for its owner and admins; never cached or indexed. */
export async function GET(_req: Request, ctx: Ctx) {
  const auth = await requireRoles(["seller", "admin"]);
  if (auth.error) return auth.error;
  const doc = await prisma.sellerDocument.findUnique({ where: { id: (await ctx.params).id } });
  if (!doc || (auth.session.role !== "admin" && doc.userId !== auth.session.sub)) {
    return jsonError("Document not found", 404);
  }
  return new Response(new Uint8Array(doc.data), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Length": String(doc.size),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const userId = gate.session.sub;
  const doc = await prisma.sellerDocument.findUnique({
    where: { id: (await ctx.params).id },
    select: { id: true, userId: true, kind: true, sellerType: { select: { type: true, status: true } } },
  });
  if (!doc || doc.userId !== userId) return jsonError("Document not found", 404);
  // Approved on this document, or being reviewed with it: it has to stay on record.
  if (["pending", "under_review", "approved"].includes(doc.sellerType.status)) {
    return jsonError("This document is part of your approval and can't be removed", 409);
  }
  await prisma.$transaction(async (tx) => {
    await tx.sellerDocument.delete({ where: { id: doc.id } });
    await logSeller(tx, { userId, scope: "type", refKey: doc.sellerType.type, action: "document_removed", note: doc.kind });
  });
  return jsonOk(await sellerBusiness(userId));
}
