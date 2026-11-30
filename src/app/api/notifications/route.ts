import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";

export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: session.sub },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.notification.count({ where: { userId: session.sub, readAt: null } }),
  ]);
  return jsonOk({
    unread,
    notifications: rows.map((n) => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(n.data) as Record<string, unknown>;
      } catch {
        /* keep empty */
      }
      return {
        id: n.id,
        type: n.type,
        data,
        link: n.link,
        read: Boolean(n.readAt),
        createdAt: n.createdAt.toISOString(),
      };
    }),
  });
}

const patchSchema = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ ids: z.array(z.string()).min(1).max(100) }),
]);

/** Marks one, some, or all of the user's notifications as read. */
export async function PATCH(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Nothing to mark", 400);
  await prisma.notification.updateMany({
    where: {
      userId: session.sub,
      readAt: null,
      ...("ids" in parsed.data ? { id: { in: parsed.data.ids } } : {}),
    },
    data: { readAt: new Date() },
  });
  return jsonOk({ ok: true });
}
