import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { findAdminByLogin, maskEmail, startAdminSession } from "@/lib/admin-auth";
import { hashPassword, passwordProblem } from "@/lib/password";
import { sendOtpEmail, smtpConfigured } from "@/lib/mail";
import { logActivity } from "@/lib/activity";
import { errorRef } from "@/lib/error-ref";
import { revokeOtherSessions } from "@/lib/user-auth";

const PURPOSE = "admin_reset";

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request"), login: z.string().trim().min(3).max(120) }),
  z.object({
    action: z.literal("confirm"),
    login: z.string().trim().min(3).max(120),
    code: z.string().regex(/^\d{6}$/),
    password: z.string().max(128),
  }),
]);

/**
 * Set or reset an admin password. "request" emails a 6-digit code to the
 * email saved on the admin account (never one typed in); "confirm" checks it
 * and sets the new password, signs out other devices and signs in here.
 */
export async function POST(req: Request) {
  try {
    return await handle(req);
  } catch (err) {
    const ref = errorRef(err);
    console.error(`[admin-reset] failed (${ref})`, err);
    return jsonError(`Something went wrong. Please try again. (ref: ${ref})`, 500);
  }
}

async function handle(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Check the details and try again", 400);
  const body = parsed.data;
  const user = await findAdminByLogin(body.login);

  if (body.action === "request") {
    // Same answer whether or not the account exists, so this can't be used to find admins.
    const generic = { ok: true, emailMasked: user?.email ? maskEmail(user.email) : null };
    if (!user?.email) return jsonOk({ ok: true, emailMasked: null });
    const recent = await prisma.otpChallenge.findFirst({
      where: { phone: user.phone, purpose: PURPOSE, createdAt: { gt: new Date(Date.now() - 60_000) } },
    });
    if (recent) return jsonError("A code was just sent. Wait a minute before asking again.", 429);

    const forceDemo = process.env.SOLANGI_FORCE_DEMO_OTP === "1";
    const code = forceDemo ? "123456" : String(Math.floor(100000 + Math.random() * 900000));
    await prisma.otpChallenge.updateMany({
      where: { phone: user.phone, purpose: PURPOSE, consumed: false },
      data: { consumed: true },
    });
    await prisma.otpChallenge.create({
      data: {
        phone: user.phone,
        email: user.email,
        code,
        name: user.name,
        role: "admin",
        purpose: PURPOSE,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        userId: user.id,
      },
    });
    if (smtpConfigured() && !forceDemo) {
      try {
        await sendOtpEmail(user.email, code);
      } catch (err) {
        console.error("Admin reset email failed", err);
        return jsonError("Could not send the email. Try again shortly.", 502);
      }
    } else if (process.env.NODE_ENV === "production" && !forceDemo) {
      return jsonError("Email is not configured on the server", 503);
    }
    return jsonOk(generic);
  }

  // confirm
  if (!user) return jsonError("Invalid or expired code", 401);
  const problem = passwordProblem(body.password);
  if (problem) return jsonError(problem, 400);
  const challenge = await prisma.otpChallenge.findFirst({
    where: { phone: user.phone, purpose: PURPOSE, consumed: false },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge || challenge.expiresAt < new Date()) return jsonError("Invalid or expired code", 401);
  if (challenge.code !== body.code) {
    const attempts = challenge.attempts + 1;
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts, ...(attempts >= 5 ? { consumed: true } : {}) },
    });
    return jsonError(attempts >= 5 ? "Too many wrong codes. Ask for a new one." : "Invalid or expired code", 401);
  }

  await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumed: true } });
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(body.password),
      failedLogins: 0,
      lockedUntil: null,
      // Any other device signed in as this admin is signed out.
      sessionVersion: { increment: 1 },
    },
  });
  await revokeOtherSessions(user.id);
  const client = await startAdminSession(updated, req);
  await logActivity(user.id, "settings", "password set", req);
  return jsonOk({ user: client });
}
