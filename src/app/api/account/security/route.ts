import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/password";
import { normalizePhone } from "@/lib/phone";
import { refreshSessionCookie } from "@/lib/session";
import { logActivity } from "@/lib/activity";
import { notify } from "@/lib/notify";
import {
  CODE_MINUTES,
  closeOpenCodes,
  codeSentRecently,
  consumeCode,
  deliverCode,
  deviceLabel,
  emailTaken,
  isEmail,
  lockMessage,
  maskEmail,
  newCode,
  recordWrongPassword,
  revokeOtherSessions,
} from "@/lib/user-auth";

/** Sign-in security for the signed-in person: password, mobile, email, two-step sign-in, devices. */
export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const [user, devices, logins] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: session.sub },
      select: { phone: true, email: true, passwordHash: true, twoFactorEnabled: true },
    }),
    prisma.userSession.findMany({
      where: { userId: session.sub, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
      take: 20,
    }),
    prisma.activityLog.findMany({
      where: { userId: session.sub, action: "login" },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);
  return jsonOk({
    phone: user.phone,
    email: user.email ?? null,
    hasPassword: Boolean(user.passwordHash),
    twoFactorEnabled: user.twoFactorEnabled,
    devices: devices.map((d) => ({
      id: d.id,
      device: deviceLabel(d.userAgent),
      ip: d.ip,
      signedInAt: d.createdAt.toISOString(),
      lastSeenAt: d.lastSeenAt.toISOString(),
      current: d.id === session.sid,
    })),
    logins: logins.map((l) => ({ at: l.createdAt.toISOString(), detail: l.detail, ip: l.ip })),
  });
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("password"), current: z.string().max(128).optional(), password: z.string().max(128) }),
  z.object({ action: z.literal("twoFactor"), enabled: z.boolean(), password: z.string().max(128) }),
  z.object({ action: z.literal("phone"), phone: z.string().trim().min(10).max(20), password: z.string().max(128) }),
  z.object({ action: z.literal("emailStart"), email: z.string().trim().max(120), password: z.string().max(128) }),
  z.object({ action: z.literal("emailConfirm"), code: z.string().regex(/^\d{6}$/) }),
  z.object({ action: z.literal("revoke"), sessionId: z.string().min(1).max(40) }),
]);

const CHANGE_EMAIL = "change_email";

export async function POST(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check the details and try again", 400);
  const body = parsed.data;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.sub } });

  /** Changes to sign-in details need the current password (when one is set). */
  async function passwordOk(password: string) {
    if (!user.passwordHash) return true;
    const locked = lockMessage(user);
    if (locked) return false;
    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) await recordWrongPassword(user);
    return ok;
  }
  const wrongPassword = () =>
    jsonError(lockMessage(user) ?? "Your current password is wrong", lockMessage(user) ? 429 : 401);

  switch (body.action) {
    case "password": {
      const problem = passwordProblem(body.password);
      if (problem) return jsonError(problem, 400);
      if (!(await passwordOk(body.current ?? ""))) return wrongPassword();
      const updated = await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await hashPassword(body.password),
          failedLogins: 0,
          lockedUntil: null,
          sessionVersion: { increment: 1 },
        },
      });
      // This device stays signed in; every other one is signed out.
      await revokeOtherSessions(user.id, session.sid);
      await refreshSessionCookie({ ...session, sv: updated.sessionVersion });
      await logActivity(user.id, "settings", user.passwordHash ? "password changed" : "password set", req);
      await notify(user.id, { type: "security", event: "password" });
      return jsonOk({ ok: true });
    }

    case "twoFactor": {
      if (!user.passwordHash) return jsonError("Set a password first", 400);
      if (!(await passwordOk(body.password))) return wrongPassword();
      if (body.enabled && !user.email) return jsonError("Add an email first; the code is sent there", 400);
      await prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: body.enabled } });
      await logActivity(user.id, "settings", body.enabled ? "two-step sign-in on" : "two-step sign-in off", req);
      return jsonOk({ twoFactorEnabled: body.enabled });
    }

    case "phone": {
      const phone = normalizePhone(body.phone);
      if (!/^03\d{9}$/.test(phone)) return jsonError("Enter a Pakistani mobile number, e.g. 03XX XXXXXXX", 400);
      if (phone === user.phone) return jsonError("That's already your mobile number", 400);
      if (!(await passwordOk(body.password))) return wrongPassword();
      if (await prisma.user.findUnique({ where: { phone }, select: { id: true } })) {
        return jsonError("This mobile number is used by another account", 409);
      }
      const updated = await prisma.user.update({ where: { id: user.id }, data: { phone } });
      await refreshSessionCookie({ ...session, phone: updated.phone });
      await logActivity(user.id, "settings", `mobile changed to ${phone}`, req);
      await notify(user.id, { type: "security", event: "phone", value: phone });
      return jsonOk({ phone });
    }

    case "emailStart": {
      const email = body.email.toLowerCase();
      if (!isEmail(email)) return jsonError("Enter a valid email address", 400);
      if (email === user.email) return jsonError("That's already your email", 400);
      if (!(await passwordOk(body.password))) return wrongPassword();
      if (await emailTaken(email, user.id)) return jsonError("This email is used by another account", 409);
      if (await codeSentRecently(user.phone, CHANGE_EMAIL)) {
        return jsonError("A code was just sent. Wait a minute before asking again.", 429);
      }
      const code = newCode();
      await closeOpenCodes(user.phone, CHANGE_EMAIL);
      await prisma.otpChallenge.create({
        data: {
          phone: user.phone,
          email,
          code,
          purpose: CHANGE_EMAIL,
          role: user.role,
          userId: user.id,
          expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
        },
      });
      const sent = await deliverCode(email, code);
      if (!sent.ok) return jsonError(sent.error, sent.status);
      return jsonOk({ emailMasked: maskEmail(email), hint: sent.hint });
    }

    case "emailConfirm": {
      const checked = await consumeCode(user.phone, CHANGE_EMAIL, body.code);
      if (!checked.ok) return jsonError(checked.error, 401);
      const email = checked.challenge.email!;
      if (await emailTaken(email, user.id)) return jsonError("This email is used by another account", 409);
      await prisma.user.update({ where: { id: user.id }, data: { email } });
      await logActivity(user.id, "settings", "email changed", req);
      // Tell the old address, so a takeover can't go unnoticed.
      await notify(user.id, { type: "security", event: "email", value: maskEmail(email) }, { emailTo: user.email });
      return jsonOk({ email });
    }

    case "revoke": {
      if (body.sessionId === session.sid) return jsonError("Use Sign out to end this device's session", 400);
      const done = await prisma.userSession.updateMany({
        where: { id: body.sessionId, userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (done.count === 0) return jsonError("That device is already signed out", 404);
      await logActivity(user.id, "logout_all", "one device signed out", req);
      return jsonOk({ ok: true });
    }
  }
}
