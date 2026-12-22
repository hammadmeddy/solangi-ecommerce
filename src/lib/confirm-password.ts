import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api-map";
import { LOCK_MINUTES, MAX_FAILED_LOGINS, verifyPassword } from "@/lib/password";

/** Asks for the password again before a sensitive change. Returns the refusal, or null when it's right. */
export async function confirmPassword(userId: string, password: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { passwordHash: true, failedLogins: true, lockedUntil: true },
  });
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return jsonError(`Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.`, 429);
  }
  if (await verifyPassword(password, user.passwordHash)) {
    if (user.failedLogins) await prisma.user.update({ where: { id: userId }, data: { failedLogins: 0, lockedUntil: null } });
    return null;
  }
  const failed = await prisma.user.update({ where: { id: userId }, data: { failedLogins: { increment: 1 } } });
  if (failed.failedLogins >= MAX_FAILED_LOGINS) {
    await prisma.user.update({
      where: { id: userId },
      data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
    });
  }
  return jsonError("Your password isn't right", 403);
}
