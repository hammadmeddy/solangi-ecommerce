import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { normalizePhone } from "@/lib/phone";
import { CODE_MINUTES, codeSentRecently, deliverCode, maskEmail, newCode } from "@/lib/user-auth";

const bodySchema = z.object({
  phone: z.string().min(10).max(20),
  purpose: z.enum(["register", "2fa"]),
});

/**
 * Sends a fresh code for a sign-up or two-step sign-in that is still open,
 * to the same email as before. Once a minute at most.
 */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Start again", 400);
  const phone = normalizePhone(parsed.data.phone);
  const purpose = parsed.data.purpose;

  const last = await prisma.otpChallenge.findFirst({
    where: { phone, purpose, createdAt: { gt: new Date(Date.now() - 60 * 60_000) } },
    orderBy: { createdAt: "desc" },
  });
  if (!last?.email) return jsonError("This has expired. Start again.", 410);
  if (await codeSentRecently(phone, purpose)) {
    return jsonError("A code was just sent. Wait a minute before asking again.", 429);
  }

  const code = newCode();
  await prisma.$transaction([
    prisma.otpChallenge.updateMany({ where: { phone, purpose, consumed: false }, data: { consumed: true } }),
    prisma.otpChallenge.create({
      data: {
        phone,
        email: last.email,
        code,
        name: last.name,
        role: last.role,
        purpose,
        passwordHash: last.passwordHash,
        remember: last.remember,
        userId: last.userId,
        expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
      },
    }),
  ]);
  const sent = await deliverCode(last.email, code);
  if (!sent.ok) return jsonError(sent.error, sent.status);
  return jsonOk({ ok: true, emailMasked: maskEmail(last.email), hint: sent.hint });
}
