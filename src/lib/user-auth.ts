import { createHash, randomBytes, randomInt } from "node:crypto";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import type { AuthRole } from "@/lib/auth";
import { sendOtpEmail, smtpConfigured } from "@/lib/mail";
import { logActivity } from "@/lib/activity";
import { LOCK_MINUTES, MAX_FAILED_LOGINS } from "@/lib/password";
import { sessionLifetimeMs, setSessionCookie, signSession } from "@/lib/session";

export const CODE_MINUTES = 10;
export const RESET_LINK_MINUTES = 30;

export function maskEmail(email: string) {
  return email.replace(/(.{2}).+(@.+)/, "$1***$2");
}

export function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** Accounts that can still sign in or be found (deleted ones are anonymised but kept for orders). */
const LIVE = { status: { not: "deleted" } } as const;

/**
 * The account for a mobile number (any spelling) or email.
 * Emails were never unique, so if two accounts share one the caller asks for the mobile number.
 */
export async function findUserByLogin(
  login: string,
): Promise<{ user: User | null; ambiguous?: boolean }> {
  const value = login.trim();
  if (value.includes("@")) {
    const users = await prisma.user.findMany({
      where: { email: value.toLowerCase(), ...LIVE },
      take: 2,
    });
    if (users.length > 1) return { user: null, ambiguous: true };
    return { user: users[0] ?? null };
  }
  const user = await prisma.user.findUnique({ where: { phone: normalizePhone(value) } });
  return { user: user && user.status !== "deleted" ? user : null };
}

/** Whether another live account already uses this email. */
export async function emailTaken(email: string, exceptUserId?: string) {
  const other = await prisma.user.findFirst({
    where: { email: email.trim().toLowerCase(), ...LIVE, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) },
    select: { id: true },
  });
  return Boolean(other);
}

export function lockMessage(user: Pick<User, "lockedUntil">) {
  if (!user.lockedUntil || user.lockedUntil <= new Date()) return null;
  const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
  return `Too many wrong passwords. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`;
}

/** Counts a wrong password; the 5th locks the account for 15 minutes. */
export async function recordWrongPassword(user: Pick<User, "id" | "failedLogins">) {
  const failed = user.failedLogins + 1;
  await prisma.user.update({
    where: { id: user.id },
    data:
      failed >= MAX_FAILED_LOGINS
        ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) }
        : { failedLogins: failed },
  });
}

function userAgentOf(req?: Request) {
  return (req?.headers.get("user-agent") || "").slice(0, 300);
}

function ipOf(req?: Request) {
  if (!req) return "";
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "").trim().slice(0, 64);
}

/** "Chrome on Android"-style label for a user agent. */
export function deviceLabel(ua: string) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Firefox\//.test(ua)
            ? "Firefox"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Browser";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iPhone/iPad"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "Mac"
          : /Linux/.test(ua)
            ? "Linux"
            : "another system";
  return `${browser} on ${os}`;
}

export function clientUser(user: Pick<User, "id" | "name" | "phone" | "email" | "city" | "role">) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email ?? undefined,
    city: user.city ?? undefined,
    role: user.role as AuthRole,
  };
}

/**
 * Signs this browser in: records the device (for "Active devices"), sets the
 * cookie, clears any lockout and logs the sign-in.
 */
export async function startSession(
  user: User,
  req: Request | undefined,
  opts: { remember: boolean; method?: string; role?: AuthRole },
) {
  const role = opts.role ?? (user.role as AuthRole);
  const ua = userAgentOf(req);
  const device = await prisma.userSession.create({
    data: {
      userId: user.id,
      userAgent: ua,
      ip: ipOf(req),
      remember: opts.remember,
      expiresAt: new Date(Date.now() + sessionLifetimeMs(opts.remember)),
    },
  });
  if (user.failedLogins || user.lockedUntil) {
    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  }
  const token = await signSession({
    sub: user.id,
    phone: user.phone,
    name: user.name,
    role,
    sv: user.sessionVersion,
    sid: device.id,
    rm: opts.remember,
  });
  await setSessionCookie(token, opts.remember);
  await logActivity(user.id, "login", [opts.method || "password", deviceLabel(ua)].join(" · "), req);
  return clientUser({ ...user, role });
}

/** Signs out every device of this user except `keepSessionId`. */
export async function revokeOtherSessions(userId: string, keepSessionId?: string) {
  await prisma.userSession.updateMany({
    where: { userId, revokedAt: null, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}

export function newCode() {
  return process.env.SOLANGI_FORCE_DEMO_OTP === "1" ? "123456" : String(randomInt(100000, 1000000));
}

/**
 * Emails a 6-digit code. Returns the code as a hint only when no mail server is
 * set up outside production (local testing).
 */
export async function deliverCode(email: string, code: string): Promise<{ ok: true; hint?: string } | { ok: false; status: number; error: string }> {
  const forceDemo = process.env.SOLANGI_FORCE_DEMO_OTP === "1";
  if (smtpConfigured() && !forceDemo) {
    try {
      await sendOtpEmail(email, code);
      return { ok: true };
    } catch (err) {
      console.error("Code email failed", err);
      return { ok: false, status: 502, error: "Could not send the email. Try again shortly." };
    }
  }
  if (process.env.NODE_ENV === "production" && !forceDemo) {
    return { ok: false, status: 503, error: "Email is not configured on the server" };
  }
  return { ok: true, hint: code };
}

/** Checks the latest open code for this phone and purpose; 5 wrong tries end it. */
export async function consumeCode(phone: string, purpose: string | string[], code: string) {
  const challenge = await prisma.otpChallenge.findFirst({
    where: { phone, consumed: false, purpose: { in: Array.isArray(purpose) ? purpose : [purpose] } },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge || challenge.expiresAt < new Date()) {
    return { ok: false as const, error: "Invalid or expired code" };
  }
  if (challenge.code !== code) {
    const attempts = challenge.attempts + 1;
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts, ...(attempts >= 5 ? { consumed: true } : {}) },
    });
    return {
      ok: false as const,
      error: attempts >= 5 ? "Too many wrong codes. Request a new one." : "Invalid or expired code",
    };
  }
  await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumed: true } });
  return { ok: true as const, challenge };
}

/** Ends older open codes of the same kind, so only the newest one works. */
export async function closeOpenCodes(phone: string, purpose: string) {
  await prisma.otpChallenge.updateMany({
    where: { phone, purpose, consumed: false },
    data: { consumed: true },
  });
}

export async function codeSentRecently(phone: string, purpose: string) {
  const recent = await prisma.otpChallenge.findFirst({
    where: { phone, purpose, createdAt: { gt: new Date(Date.now() - 60_000) } },
    select: { id: true },
  });
  return Boolean(recent);
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newResetToken() {
  return randomBytes(32).toString("base64url");
}

export function siteUrl() {
  return (process.env.SOLANGI_SITE_URL || "https://solangiecommerce.com").replace(/\/+$/, "");
}
