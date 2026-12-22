import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { isNoteGroup, NOTE_GROUPS } from "@/lib/notification-groups";

export async function GET(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const url = new URL(req.url);
  const before = new Date(url.searchParams.get("before") ?? "");
  const group = url.searchParams.get("group");
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({
      where: {
        userId: session.sub,
        ...(url.searchParams.get("unread") === "1" ? { readAt: null } : {}),
        ...(isNoteGroup(group) ? { type: { in: [...NOTE_GROUPS[group]] } } : {}),
        ...(Number.isNaN(before.getTime()) ? {} : { createdAt: { lt: before } }),
      },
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

/** Removes the user's own notifications. */
export async function DELETE(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = z.object({ ids: z.array(z.string()).min(1).max(100) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Nothing to delete", 400);
  await prisma.notification.deleteMany({ where: { userId: session.sub, id: { in: parsed.data.ids } } });
  return jsonOk({ ok: true });
}
