import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";

export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const rows = await prisma.activityLog.findMany({
    where: { userId: session.sub },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return jsonOk({
    activity: rows.map((a) => ({
      id: a.id,
      action: a.action,
      detail: a.detail,
      ip: a.ip,
      createdAt: a.createdAt.toISOString(),
    })),
  });
}
