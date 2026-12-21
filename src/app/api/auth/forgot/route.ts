import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { isAdminPhone } from "@/lib/api-auth";
import { sendMail, smtpConfigured } from "@/lib/mail";
import {
  RESET_LINK_MINUTES,
  hashToken,
  isEmail,
  newResetToken,
  siteUrl,
} from "@/lib/user-auth";
import { errorRef } from "@/lib/error-ref";

const bodySchema = z.object({
  email: z.string().trim().max(120),
  locale: z.enum(["en", "ur"]).optional(),
});

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * "Forgot password": emails a link (valid 30 minutes, works once) to every
 * customer or seller account saved with this email. The answer is the same
 * whether or not an account exists, so it can't be used to find accounts.
 * Admins use the admin reset page instead.
 */
export async function POST(req: Request) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success || !isEmail(parsed.data.email)) return jsonError("Enter a valid email address", 400);
    const email = parsed.data.email.toLowerCase();
    const locale = parsed.data.locale ?? "en";
    const generic = jsonOk({ ok: true });

    const users = (
      await prisma.user.findMany({
        where: { email, status: { not: "deleted" } },
        select: { id: true, name: true, phone: true, role: true, status: true },
        take: 5,
      })
    ).filter((u) => !isAdminPhone(u.phone, u.role) && u.status === "active");
    if (users.length === 0) return generic;

    const links: { phone: string; url: string }[] = [];
    for (const user of users) {
      const recent = await prisma.passwordReset.findFirst({
        where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60_000) } },
        select: { id: true },
      });
      if (recent) continue;
      const token = newResetToken();
      await prisma.passwordReset.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + RESET_LINK_MINUTES * 60_000),
        },
      });
      links.push({ phone: user.phone, url: `${siteUrl()}/${locale}/auth/reset?token=${token}` });
    }
    if (links.length === 0) return generic;

    const forceDemo = process.env.SOLANGI_FORCE_DEMO_OTP === "1";
    if (!smtpConfigured() || forceDemo) {
      if (process.env.NODE_ENV === "production" && !forceDemo) {
        return jsonError("Email is not configured on the server", 503);
      }
      // Local testing without a mail server: hand the link back.
      return jsonOk({ ok: true, demoLink: links[0].url });
    }

    const name = users[0].name;
    const many = links.length > 1;
    const text = [
      `Hello ${name},`,
      "",
      "Use this link to set a new password for your Solangi account. It works once and expires in 30 minutes.",
      ...links.map((l) => (many ? `Account ${l.phone.slice(0, 4)}•••${l.phone.slice(-3)}: ${l.url}` : l.url)),
      "",
      "If you didn't ask for this, ignore this email. Your password stays the same.",
    ].join("\n");
    const html = `
      <div style="font-family:Georgia,serif;line-height:1.5;color:#1a1a1a">
        <p>Hello ${escapeHtml(name)},</p>
        <p>Use the button below to set a new password for your Solangi account. It works once and expires in 30 minutes.</p>
        ${links
          .map(
            (l) => `<p>${many ? `Account ${escapeHtml(l.phone.slice(0, 4))}•••${escapeHtml(l.phone.slice(-3))}<br/>` : ""}
            <a href="${l.url}" style="display:inline-block;background:#0f3d3a;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-family:Arial,sans-serif">Set a new password</a></p>`,
          )
          .join("")}
        <p style="color:#666;font-size:13px">If you didn't ask for this, ignore this email. Your password stays the same.</p>
        <p style="color:#666;font-size:12px">YOUR TRUST IS OUR WEALTH · solangiecommerce.com</p>
      </div>`;
    try {
      await sendMail({ to: email, subject: "Reset your Solangi password", text, html });
    } catch (err) {
      console.error("Reset email failed", err);
      return jsonError("Could not send the email. Try again shortly.", 502);
    }
    return generic;
  } catch (err) {
    const ref = errorRef(err);
    console.error(`[forgot] failed (${ref})`, err);
    return jsonError(`Something went wrong. Please try again. (ref: ${ref})`, 500);
  }
}
