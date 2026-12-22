import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { loadTicket, TICKET_INCLUDE, toClientTicket } from "@/lib/support";
import { saveImageUpload } from "@/lib/uploads";
import { notify } from "@/lib/notify";

const bodySchema = z.object({ body: z.string().trim().min(2).max(2000), imageDataUrl: z.string().max(2_200_000).optional() });

/**
 * Adds a message. An admin reply marks the request "answered" and alerts the
 * customer; a customer message reopens it for the support team.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Write a message first", 400);

  const isAdmin = session.role === "admin";
  const ticket = await loadTicket((await ctx.params).id, session.sub, isAdmin);
  if (!ticket) return jsonError("Request not found", 404);

  let attachmentUrl: string | null = null;
  if (parsed.data.imageDataUrl) {
    try {
      attachmentUrl = await saveImageUpload("support", `${ticket.publicId}-${crypto.randomUUID().slice(0, 8)}`, parsed.data.imageDataUrl);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : "Could not save the picture", 400);
    }
  }

  const updated = await prisma.supportTicket.update({
    where: { id: ticket.id },
    data: {
      status: isAdmin ? "answered" : "open",
      ...(isAdmin && !ticket.firstReplyAt ? { firstReplyAt: new Date() } : {}),
      ...(isAdmin ? {} : { resolvedAt: null }),
      messages: { create: { authorId: session.sub, fromStaff: isAdmin, body: parsed.data.body, attachmentUrl } },
    },
    include: TICKET_INCLUDE,
  });

  if (isAdmin) {
    await notify(ticket.userId, { type: "ticket_reply", ticket: ticket.publicId, subject: ticket.subject });
  }
  return jsonOk({ ticket: toClientTicket(updated) });
}
