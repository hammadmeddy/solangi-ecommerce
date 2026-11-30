import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { loadTicket, TICKET_INCLUDE, toClientTicket } from "@/lib/support";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const ticket = await loadTicket((await ctx.params).id, session.sub, session.role === "admin");
  if (!ticket) return jsonError("Request not found", 404);
  return jsonOk({ ticket: toClientTicket(ticket) });
}

const patchSchema = z.object({ status: z.enum(["open", "closed"]) });

/** Close or reopen. Customers and admins can both do this. */
export async function PATCH(req: Request, ctx: Ctx) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Status must be open or closed", 400);
  const ticket = await loadTicket((await ctx.params).id, session.sub, session.role === "admin");
  if (!ticket) return jsonError("Request not found", 404);
  const updated = await prisma.supportTicket.update({
    where: { id: ticket.id },
    data: { status: parsed.data.status },
    include: TICKET_INCLUDE,
  });
  return jsonOk({ ticket: toClientTicket(updated) });
}
