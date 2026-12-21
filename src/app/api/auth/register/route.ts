import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { hashPassword, passwordProblem } from "@/lib/password";
import { normalizePhone } from "@/lib/phone";
import {
  CODE_MINUTES,
  closeOpenCodes,
  codeSentRecently,
  deliverCode,
  emailTaken,
  isEmail,
  maskEmail,
  newCode,
} from "@/lib/user-auth";
import { errorRef } from "@/lib/error-ref";

const bodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(10).max(20),
  email: z.string().trim().max(120),
  password: z.string().max(128),
});

/**
 * Sign-up step 1: checks the details and emails a 6-digit code. The account is
 * only created (with this password) once the code is entered, which proves the
 * email belongs to the person signing up.
 */
export async function POST(req: Request) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError("Fill in your name, mobile number, email and password", 400);
    const name = parsed.data.name;
    const phone = normalizePhone(parsed.data.phone);
    const email = parsed.data.email.toLowerCase();

    if (!/^03\d{9}$/.test(phone)) return jsonError("Enter a Pakistani mobile number, e.g. 03XX XXXXXXX", 400);
    if (!isEmail(email)) return jsonError("Enter a valid email address", 400);
    const problem = passwordProblem(parsed.data.password);
    if (problem) return jsonError(problem, 400);

    const existing = await prisma.user.findUnique({ where: { phone }, select: { status: true, passwordHash: true } });
    if (existing && existing.status !== "deleted") {
      return jsonError(
        existing.passwordHash
          ? "This mobile number already has an account. Sign in instead."
          : "This mobile number already has an account. Use “Forgot password” to set a password for it.",
        409,
      );
    }
    if (await emailTaken(email)) {
      return jsonError("This email is already used by another account. Sign in, or use a different email.", 409);
    }
    if (await codeSentRecently(phone, "register")) {
      return jsonError("A code was just sent. Wait a minute before asking again.", 429);
    }

    const code = newCode();
    await closeOpenCodes(phone, "register");
    await prisma.otpChallenge.create({
      data: {
        phone,
        email,
        code,
        name,
        role: "customer",
        purpose: "register",
        passwordHash: await hashPassword(parsed.data.password),
        expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
      },
    });
    const sent = await deliverCode(email, code);
    if (!sent.ok) return jsonError(sent.error, sent.status);
    return jsonOk({ ok: true, phone, emailMasked: maskEmail(email), hint: sent.hint });
  } catch (err) {
    const ref = errorRef(err);
    console.error(`[register] failed (${ref})`, err);
    return jsonError(`Could not start your sign-up right now. Please try again. (ref: ${ref})`, 500);
  }
}
