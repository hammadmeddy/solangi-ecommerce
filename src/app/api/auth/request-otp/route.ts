import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import type { AuthRole } from "@/lib/auth";
import { sendOtpEmail, smtpConfigured } from "@/lib/mail";
import { isAdminPhone } from "@/lib/api-auth";
import { normalizePhone } from "@/lib/phone";
import { errorRef } from "@/lib/error-ref";

const bodySchema = z.object({
  phone: z.string().min(10).max(20),
  email: z.string().email().optional(),
  name: z.string().min(1).max(80).optional(),
  role: z.enum(["customer", "seller", "admin"]).optional(),
  purpose: z.enum(["login", "register", "admin"]).optional(),
});

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) return jsonError("Invalid phone or payload", 400);

    const phone = normalizePhone(parsed.data.phone);
    const purpose = parsed.data.purpose ?? "login";
    const existing = await prisma.user.findUnique({ where: { phone } });

    // Admins sign in with a password, never with an email code.
    if (purpose === "admin" || (existing && isAdminPhone(phone, existing.role))) {
      return jsonError("Admins sign in with their password on the admin sign-in page.", 403);
    }
    // Roles are never taken from the request: public sign-up always creates a
    // customer, and "seller" at register is only an intent to apply.
    const role: AuthRole = "customer";
    if (existing && existing.status !== "active") {
      return jsonError("This account is suspended. Contact Solangi support.", 403);
    }
    // An existing account's code always goes to the email saved on it, never to
    // one typed into the form (that would let anyone who knows the phone number
    // take the account over). New accounts, or old ones without an email, use
    // the email given.
    const email =
      existing?.email?.trim().toLowerCase() ||
      parsed.data.email?.trim().toLowerCase() ||
      "";

    if (!email) {
      return jsonError("Email is required to receive your OTP code", 400);
    }

    const name =
      parsed.data.name?.trim() ||
      existing?.name ||
      "Solangi Member";

    const forceDemo = process.env.SOLANGI_FORCE_DEMO_OTP === "1";
    const code = forceDemo
      ? "123456"
      : String(Math.floor(100000 + Math.random() * 900000));

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await prisma.otpChallenge.create({
      data: {
        phone,
        email,
        code,
        name,
        role,
        purpose,
        expiresAt,
        userId: existing?.id,
      },
    });

    let emailed = false;

    if (smtpConfigured() && !forceDemo) {
      try {
        await sendOtpEmail(email, code);
        emailed = true;
      } catch (err) {
        console.error("OTP email failed", err);
        if (process.env.NODE_ENV === "production") {
          return jsonError("Could not send OTP email. Try again shortly.", 502);
        }
      }
    } else if (process.env.NODE_ENV === "production" && !forceDemo) {
      return jsonError("Email OTP is not configured on the server", 503);
    }

    const mask = email.replace(/(.{2}).+(@.+)/, "$1***$2");
    return jsonOk({
      ok: true,
      phone,
      emailMasked: mask,
      delivery: emailed ? "email" : "demo",
      demo: !emailed,
      hint: !emailed ? code : undefined,
    });
  } catch (err) {
    const ref = errorRef(err);
    console.error(`[request-otp] failed (${ref})`, err);
    return jsonError(`Could not send the code right now. Please try again. (ref: ${ref})`, 500);
  }
}
