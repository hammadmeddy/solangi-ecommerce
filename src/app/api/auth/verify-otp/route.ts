import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { normalizePhone } from "@/lib/phone";
import { errorRef } from "@/lib/error-ref";
import { consumeCode, emailTaken, startSession } from "@/lib/user-auth";

const bodySchema = z.object({
  phone: z.string().min(10).max(20),
  code: z.string().regex(/^\d{6}$/),
  /** "register" finishes sign-up; "2fa" finishes a two-step sign-in */
  purpose: z.enum(["register", "2fa"]),
});

export async function POST(req: Request) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError("Enter a valid 6-digit code", 400);
    const phone = normalizePhone(parsed.data.phone);

    const checked = await consumeCode(phone, parsed.data.purpose, parsed.data.code);
    if (!checked.ok) return jsonError(checked.error, 401);
    const challenge = checked.challenge;

    if (parsed.data.purpose === "2fa") {
      const user = challenge.userId ? await prisma.user.findUnique({ where: { id: challenge.userId } }) : null;
      if (!user || user.status !== "active") return jsonError("This account can't sign in. Contact Solangi support.", 403);
      return jsonOk({ user: await startSession(user, req, { remember: challenge.remember, method: "password + code" }) });
    }

    // Sign-up: create the account now that the email is confirmed.
    const email = challenge.email?.toLowerCase() || null;
    if (!challenge.passwordHash || !email) return jsonError("Start the sign-up again", 400);
    if (await prisma.user.findUnique({ where: { phone }, select: { id: true } })) {
      return jsonError("This mobile number already has an account. Sign in instead.", 409);
    }
    if (await emailTaken(email)) {
      return jsonError("This email is already used by another account.", 409);
    }
    const user = await prisma.user.create({
      data: {
        phone,
        email,
        name: challenge.name || "Solangi Member",
        role: "customer",
        passwordHash: challenge.passwordHash,
      },
    });
    return jsonOk({ user: await startSession(user, req, { remember: true, method: "sign-up" }) });
  } catch (err) {
    const ref = errorRef(err);
    console.error(`[verify-otp] failed (${ref})`, err);
    return jsonError(`Could not sign you in right now. Please try again. (ref: ${ref})`, 500);
  }
}
