import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { refreshSessionCookie } from "@/lib/session";
import { logActivity } from "@/lib/activity";

// Mobile number and email are what you sign in with, so they change only under
// Settings & security (password needed, and the new email is confirmed by code).
const bodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  city: z.string().trim().max(60).optional(),
});

export async function PATCH(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check your name", 400);

  const user = await prisma.user.update({
    where: { id: session.sub },
    data: {
      name: parsed.data.name,
      ...(parsed.data.city !== undefined ? { city: parsed.data.city || null } : {}),
    },
  });

  // Keep the cookie's display name in step.
  await refreshSessionCookie({ ...session, name: user.name });
  await logActivity(user.id, "profile", "", req);

  return jsonOk({
    user: {
      id: user.id,
      name: user.name,
      phone: user.phone,
      email: user.email ?? undefined,
      city: user.city ?? undefined,
      role: user.role,
    },
  });
}
