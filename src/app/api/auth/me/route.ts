import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api-map";
import { clearSessionCookie, getSession } from "@/lib/session";

export async function GET() {
  const session = await getSession();
  if (!session) return jsonOk({ user: null });

  const user = await prisma.user.findUnique({ where: { id: session.sub } });
  if (!user || user.status !== "active") {
    await clearSessionCookie();
    return jsonOk({ user: null, suspended: user?.status === "suspended" });
  }
  // Signed out everywhere after this cookie was issued.
  if ((session.sv ?? 0) !== user.sessionVersion) {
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
      locale: user.locale,
    },
  });
}
