import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { findAdminByLogin, startAdminSession } from "@/lib/admin-auth";
import { LOCK_MINUTES, MAX_FAILED_LOGINS, verifyPassword } from "@/lib/password";
import { logActivity } from "@/lib/activity";

const bodySchema = z.object({
  login: z.string().trim().min(3).max(120),
  password: z.string().min(1).max(128),
});

const WRONG = "Wrong phone/email or password";

/**
 * Admin sign-in with a password (no email code). After 5 wrong passwords the
 * account is locked for 15 minutes. The answer never says which part was wrong.
 */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(WRONG, 400);

  const user = await findAdminByLogin(parsed.data.login);
  if (!user) return jsonError(WRONG, 401);
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    return jsonError(`Too many wrong passwords. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`, 429);
  }
  if (!user.passwordHash) {
    return jsonError("No password set yet. Use “Set or reset password” below.", 401);
  }

  const ok = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!ok) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({
      where: { id: user.id },
      data:
        failed >= MAX_FAILED_LOGINS
          ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) }
          : { failedLogins: failed },
    });
    return jsonError(WRONG, 401);
  }

  await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  const client = await startAdminSession(user);
  await logActivity(user.id, "login", "password", req);
  return jsonOk({ user: client });
}
