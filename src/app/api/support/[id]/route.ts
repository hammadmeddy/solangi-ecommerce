import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { loadTicket, TICKET_INCLUDE, TICKET_PRIORITIES, TICKET_STATUSES, toClientTicket } from "@/lib/support";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const ticket = await loadTicket((await ctx.params).id, session.sub, session.role === "admin");
  if (!ticket) return jsonError("Request not found", 404);
  return jsonOk({ ticket: toClientTicket(ticket) });
}

const patchSchema = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assigneeId: z.string().nullable().optional(),
});

/** Close or reopen (the person who asked, and admins). Admins also set the status, priority and who handles it. */
export async function PATCH(req: Request, ctx: Ctx) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid change to this request", 400);
  const ticket = await loadTicket((await ctx.params).id, session.sub, session.role === "admin");
  if (!ticket) return jsonError("Request not found", 404);
  const isAdmin = session.role === "admin";
  const { status, priority, assigneeId } = parsed.data;
  if (!isAdmin && (priority || assigneeId !== undefined || (status && status !== "open" && status !== "closed"))) {
    return jsonError("Not allowed", 403);
  }
  if (assigneeId && !(await prisma.user.count({ where: { id: assigneeId, role: "admin" } }))) return jsonError("Choose an admin", 400);
  const done = status === "resolved" || status === "closed";
  const updated = await prisma.supportTicket.update({
    where: { id: ticket.id },
    data: {
      status,
      priority,
      assigneeId,
      ...(status ? { resolvedAt: done ? (ticket.resolvedAt ?? new Date()) : null } : {}),
    },
    include: TICKET_INCLUDE,
  });
  return jsonOk({ ticket: toClientTicket(updated) });
}
