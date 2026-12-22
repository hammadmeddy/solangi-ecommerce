import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { logSeller } from "@/lib/seller-business";
import { notify } from "@/lib/notify";

const schema = z.object({ action: z.enum(["verify", "reject"]), note: z.string().trim().max(180).optional() });

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid account update", 400);
  const { action, note } = parsed.data;
  if (action === "reject" && !note) return jsonError("Tell the seller why", 400);
  const account = await prisma.payoutAccount.findUnique({ where: { id: (await ctx.params).id } });
  if (!account) return jsonError("Account not found", 404);
  const status = action === "verify" ? "verified" : "rejected";
  if (account.status === status) return jsonError(`Already ${status}`, 409);
  await prisma.$transaction(async (tx) => {
    await tx.payoutAccount.update({ where: { id: account.id }, data: { status, note: note ?? "", reviewedAt: new Date() } });
    await logSeller(tx, { userId: account.userId, scope: "account", refKey: account.id, action: status, note, byAdmin: true });
  });
  await notify(account.userId, { type: "seller_update", what: "account", name: account.accountNumber.slice(-4), status, note });
  return jsonOk({ ok: true });
}
