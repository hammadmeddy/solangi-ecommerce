import type { User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isAdminPhone } from "@/lib/api-auth";
import { setSessionCookie, signSession } from "@/lib/session";
import type { AuthRole } from "@/lib/auth";
import { normalizePhone } from "@/lib/phone";

/** An admin found by phone (spaces/dashes ignored) or email; null if not an active admin. */
export async function findAdminByLogin(login: string) {
  const value = login.trim();
  const user = value.includes("@")
    ? // Emails aren't unique across accounts, so only an admin account matches.
      await prisma.user.findFirst({ where: { email: value.toLowerCase(), role: "admin" } })
    : await prisma.user.findUnique({ where: { phone: normalizePhone(value) } });
  if (!user || user.status !== "active") return null;
  if (!isAdminPhone(user.phone, user.role)) return null;
  return user;
}

export async function startAdminSession(user: User) {
  const role: AuthRole = "admin";
  if (user.role !== "admin") {
    // Allow-listed phone (SOLANGI_ADMIN_PHONES) signing in for the first time.
    await prisma.user.update({ where: { id: user.id }, data: { role } });
  }
  await setSessionCookie(
    await signSession({ sub: user.id, phone: user.phone, name: user.name, role, sv: user.sessionVersion }),
  );
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email ?? undefined,
    role,
  };
}

export function maskEmail(email: string) {
  return email.replace(/(.{2}).+(@.+)/, "$1***$2");
}
