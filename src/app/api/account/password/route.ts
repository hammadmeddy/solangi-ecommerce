import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/password";
import { setSessionCookie, signSession } from "@/lib/session";
import { logActivity } from "@/lib/activity";

const bodySchema = z.object({
  current: z.string().max(128).optional(),
  password: z.string().max(128),
});

/** A signed-in admin changes their own password (the current one is needed if one is set). */
export async function POST(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter the new password", 400);
  const problem = passwordProblem(parsed.data.password);
  if (problem) return jsonError(problem, 400);

  const user = await prisma.user.findUniqueOrThrow({ where: { id: gate.session.sub } });
  if (user.passwordHash && !(await verifyPassword(parsed.data.current ?? "", user.passwordHash))) {
    return jsonError("Your current password is wrong", 401);
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(parsed.data.password),
      failedLogins: 0,
      lockedUntil: null,
      sessionVersion: { increment: 1 },
    },
  });
  // Keep this browser signed in; other devices are signed out.
  await setSessionCookie(
    await signSession({ ...gate.session, sv: updated.sessionVersion }),
  );
  await logActivity(user.id, "settings", "password changed", req);
  return jsonOk({ ok: true });
}

/** Whether the signed-in admin has a password yet. */
export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: gate.session.sub },
    select: { passwordHash: true },
  });
  return jsonOk({ hasPassword: Boolean(user.passwordHash) });
}
