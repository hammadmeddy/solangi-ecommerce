import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { RETURN_STATUSES, toClientReturn } from "@/lib/returns";

export async function GET(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const status = new URL(req.url).searchParams.get("status") || "";
  const rows = await prisma.returnRequest.findMany({
    where: (RETURN_STATUSES as readonly string[]).includes(status) ? { status } : {},
    include: {
      order: { select: { publicId: true, totalPkr: true, summary: true } },
      responses: { include: { seller: { select: { store: { select: { name: true } } } } } },
      user: { select: { name: true, phone: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return jsonOk({ returns: rows.map(toClientReturn) });
}
