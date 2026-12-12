import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { setSessionCookie, signSession } from "@/lib/session";
import type { AuthRole } from "@/lib/auth";
import { isAdminPhone } from "@/lib/api-auth";
import { logActivity } from "@/lib/activity";
import { normalizePhone } from "@/lib/phone";
import { errorRef } from "@/lib/error-ref";

const bodySchema = z.object({
  phone: z.string().min(10).max(20),
  code: z.string().regex(/^\d{6}$/),
  /** Friend's referral code, only used when this creates a new account */
  referralCode: z.string().trim().max(16).optional(),
});

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) return jsonError("Enter a valid 6-digit code", 400);

    const phone = normalizePhone(parsed.data.phone);
    const code = parsed.data.code;

    const challenge = await prisma.otpChallenge.findFirst({
      where: { phone, consumed: false, purpose: { in: ["login", "register"] } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        phone: true,
        email: true,
        code: true,
        name: true,
        role: true,
        purpose: true,
        expiresAt: true,
        attempts: true,
      },
    });

    if (!challenge) return jsonError("Invalid or expired code", 401);
    if (challenge.code !== code) {
      // Five wrong tries and the code stops working, so it can't be guessed.
      const attempts = challenge.attempts + 1;
      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts, ...(attempts >= 5 ? { consumed: true } : {}) },
      });
      return jsonError(attempts >= 5 ? "Too many wrong codes. Request a new one." : "Invalid or expired code", 401);
    }
    if (challenge.expiresAt.getTime() < Date.now()) {
      return jsonError("Code expired — request a new one", 401);
    }

    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumed: true },
    });

    const existingUser = await prisma.user.findUnique({ where: { phone } });
    if (existingUser && existingUser.status !== "active") {
      return jsonError("This account is suspended. Contact Solangi support.", 403);
    }
    if (existingUser && isAdminPhone(existingUser.phone, existingUser.role)) {
      return jsonError("Admins sign in with their password on the admin sign-in page.", 403);
    }
    const email = challenge.email?.trim().toLowerCase() || undefined;


    const user = existingUser
      ? await prisma.user.update({
          where: { id: existingUser.id },
          data: {
            // A saved email is never replaced from the sign-in form.
            ...(email && !existingUser.email ? { email } : {}),
            ...(challenge.purpose === "register" && challenge.name
              ? { name: challenge.name }
              : {}),
          },
        })
      : await prisma.user.create({
          data: {
            phone,
            name: challenge.name || "Solangi Member",
            role: "customer",
            email,
            referredById: await referrerFor(parsed.data.referralCode),
          },
        });

    const role = user.role as AuthRole;
    const token = await signSession({
      sub: user.id,
      phone: user.phone,
      name: user.name,
      role,
      sv: user.sessionVersion,
    });
    await setSessionCookie(token);
    await logActivity(user.id, "login", "", req);

    return jsonOk({
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        email: user.email ?? undefined,
        role,
      },
    });
  } catch (err) {
    const ref = errorRef(err);
    console.error(`[verify-otp] failed (${ref})`, err);
    return jsonError(`Could not sign you in right now. Please try again. (ref: ${ref})`, 500);
  }
}

async function referrerFor(code: string | undefined) {
  if (!code) return null;
  const referrer = await prisma.user.findUnique({
    where: { referralCode: code.toUpperCase() },
    select: { id: true, status: true },
  });
  return referrer?.status === "active" ? referrer.id : null;
}
