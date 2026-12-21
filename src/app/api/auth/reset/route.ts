import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { hashPassword, passwordProblem } from "@/lib/password";
import { logActivity } from "@/lib/activity";
import { hashToken, revokeOtherSessions } from "@/lib/user-auth";

const tokenSchema = z.string().min(20).max(200);
const bodySchema = z.object({ token: tokenSchema, password: z.string().max(128) });

async function openReset(token: string) {
  const reset = await prisma.passwordReset.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, status: true, phone: true } } },
  });
  if (!reset || reset.usedAt || reset.expiresAt < new Date() || reset.user.status !== "active") return null;
  return reset;
}

/** Whether a reset link still works (the page checks before showing the form). */
export async function GET(req: Request) {
  const token = tokenSchema.safeParse(new URL(req.url).searchParams.get("token") ?? "");
  if (!token.success) return jsonOk({ valid: false });
  const reset = await openReset(token.data);
  return jsonOk({ valid: Boolean(reset), phoneEnd: reset ? reset.user.phone.slice(-3) : undefined });
}

/**
 * Sets the new password from a "Forgot password" link. The link stops working,
 * every device signed in to the account is signed out, and the person signs in
 * again with the new password.
 */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a new password", 400);
  const problem = passwordProblem(parsed.data.password);
  if (problem) return jsonError(problem, 400);

  const reset = await openReset(parsed.data.token);
  if (!reset) return jsonError("This link has expired or was already used. Ask for a new one.", 410);

  const passwordHash = await hashPassword(parsed.data.password);
  const claimed = await prisma.passwordReset.updateMany({
    where: { id: reset.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count === 0) return jsonError("This link was already used. Ask for a new one.", 410);

  await prisma.user.update({
    where: { id: reset.userId },
    data: { passwordHash, failedLogins: 0, lockedUntil: null, sessionVersion: { increment: 1 } },
  });
  await revokeOtherSessions(reset.userId);
  // Any other open links for this account stop working too.
  await prisma.passwordReset.updateMany({
    where: { userId: reset.userId, usedAt: null },
    data: { usedAt: new Date() },
  });
  await logActivity(reset.userId, "settings", "password reset by email link", req);
  return jsonOk({ ok: true });
}
