import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { TICKET_STATUSES, toClientTicket } from "@/lib/support";

export async function GET(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const status = new URL(req.url).searchParams.get("status") || "";
  const rows = await prisma.supportTicket.findMany({
    where: (TICKET_STATUSES as readonly string[]).includes(status) ? { status } : {},
    include: {
      order: { select: { publicId: true } },
      user: { select: { name: true, phone: true, email: true, role: true } },
      _count: { select: { messages: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  const admins = await prisma.user.findMany({ where: { role: "admin", status: "active" }, select: { id: true, name: true } });
  return jsonOk({ tickets: rows.map(toClientTicket), admins });
}
