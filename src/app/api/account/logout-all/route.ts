import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { refreshSessionCookie } from "@/lib/session";
import { revokeOtherSessions } from "@/lib/user-auth";
import { logActivity } from "@/lib/activity";

/** Signs the user out on every other device; this browser stays signed in. */
export async function POST(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const user = await prisma.user.update({
    where: { id: session.sub },
    data: { sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  await revokeOtherSessions(session.sub, session.sid);
  await refreshSessionCookie({ ...session, sv: user.sessionVersion });
  await logActivity(session.sub, "logout_all", "", req);
  return jsonOk({ ok: true });
}
