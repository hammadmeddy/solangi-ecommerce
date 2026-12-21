import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { clearSessionCookie, getSession } from "@/lib/session";

/** Signs this device out (its row in Active devices is closed too). */
export async function POST() {
  const session = await getSession();
  if (session?.sid) {
    await prisma.userSession
      .updateMany({ where: { id: session.sid, userId: session.sub, revokedAt: null }, data: { revokedAt: new Date() } })
      .catch(() => undefined);
  }
  await clearSessionCookie();
  return jsonOk({ ok: true });
}
