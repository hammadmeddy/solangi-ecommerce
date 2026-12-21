import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { isAdminPhone } from "@/lib/api-auth";
import { verifyPassword } from "@/lib/password";
import {
  CODE_MINUTES,
  closeOpenCodes,
  deliverCode,
  findUserByLogin,
  lockMessage,
  maskEmail,
  newCode,
  recordWrongPassword,
  startSession,
} from "@/lib/user-auth";
import { errorRef } from "@/lib/error-ref";

const bodySchema = z.object({
  login: z.string().trim().min(3).max(120),
  password: z.string().min(1).max(128),
  remember: z.boolean().optional(),
});

const WRONG = "Wrong mobile number/email or password";

/**
 * Customer and seller sign-in: mobile number or email, plus password.
 * Five wrong passwords lock the account for 15 minutes, and the answer never
 * says which part was wrong. With two-step sign-in on, a code is emailed and
 * the browser is signed in by /api/auth/verify-otp instead.
 */
export async function POST(req: Request) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError(WRONG, 400);
    const { login, password } = parsed.data;
    const remember = parsed.data.remember ?? false;

    const found = await findUserByLogin(login);
    if (found.ambiguous) {
      return jsonError("More than one account uses this email. Sign in with your mobile number.", 409);
    }
    const user = found.user;
    if (!user) return jsonError(WRONG, 401);
    if (isAdminPhone(user.phone, user.role)) {
      return jsonError("Admins sign in on the admin sign-in page.", 403);
    }
    const locked = lockMessage(user);
    if (locked) return jsonError(locked, 429);
    if (!user.passwordHash) {
      return jsonError(
        "This account doesn't have a password yet. Use “Forgot password” to get a link by email and set one.",
        401,
      );
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      await recordWrongPassword(user);
      return jsonError(WRONG, 401);
    }
    if (user.status === "suspended") {
      return jsonError("This account is suspended. Contact Solangi support.", 403);
    }

    if (user.twoFactorEnabled && user.email) {
      const code = newCode();
      await closeOpenCodes(user.phone, "2fa");
      await prisma.otpChallenge.create({
        data: {
          phone: user.phone,
          email: user.email,
          code,
          name: user.name,
          role: user.role,
          purpose: "2fa",
          remember,
          expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
          userId: user.id,
        },
      });
      const sent = await deliverCode(user.email, code);
      if (!sent.ok) return jsonError(sent.error, sent.status);
      return jsonOk({
        twoFactor: true,
        phone: user.phone,
        emailMasked: maskEmail(user.email),
        hint: sent.hint,
      });
    }

    return jsonOk({ user: await startSession(user, req, { remember }) });
  } catch (err) {
    const ref = errorRef(err);
    console.error(`[login] failed (${ref})`, err);
    return jsonError(`Could not sign you in right now. Please try again. (ref: ${ref})`, 500);
  }
}
