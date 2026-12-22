import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { clearSessionCookie, getSession } from "@/lib/session";
import { deviceStillSignedIn } from "@/lib/api-auth";

export async function GET() {
  const session = await getSession();
  if (!session) return jsonOk({ user: null });

  const user = await prisma.user.findUnique({ where: { id: session.sub }, include: { avatar: { select: { updatedAt: true } } } });
  if (!user || user.status !== "active") {
    await clearSessionCookie();
    return jsonOk({ user: null, suspended: user?.status === "suspended" });
  }
  // Signed out everywhere, or this device was signed out, after this cookie was issued.
  if (
    (session.sv ?? 0) !== user.sessionVersion ||
    (session.sid && !(await deviceStillSignedIn(session.sid, user.id)))
  ) {
    await clearSessionCookie();
    return jsonOk({ user: null });
  }

  return jsonOk({
    user: {
      id: user.id,
      name: user.name,
      phone: user.phone,
      email: user.email ?? undefined,
      city: user.city ?? undefined,
      role: user.role,
      avatarAt: user.avatar?.updatedAt.getTime(),
      locale: user.locale,
      hasPassword: Boolean(user.passwordHash),
    },
  });
}
