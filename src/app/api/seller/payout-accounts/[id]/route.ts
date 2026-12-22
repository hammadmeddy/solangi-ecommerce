import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { logSeller } from "@/lib/seller-business";

type Ctx = { params: Promise<{ id: string }> };

/** Makes this the default account. Details can't be edited: a changed account is a new one to check. */
export async function PATCH(_req: Request, ctx: Ctx) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const userId = gate.session.sub;
  const account = await prisma.payoutAccount.findFirst({ where: { id: (await ctx.params).id, userId } });
  if (!account) return jsonError("Account not found", 404);
  await prisma.$transaction([
    prisma.payoutAccount.updateMany({ where: { userId }, data: { isDefault: false } }),
    prisma.payoutAccount.update({ where: { id: account.id }, data: { isDefault: true } }),
  ]);
  return jsonOk({ ok: true });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const userId = gate.session.sub;
  const account = await prisma.payoutAccount.findFirst({ where: { id: (await ctx.params).id, userId } });
  if (!account) return jsonError("Account not found", 404);
  await prisma.$transaction(async (tx) => {
    await tx.payoutAccount.delete({ where: { id: account.id } });
    const next = account.isDefault ? await tx.payoutAccount.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } }) : null;
    if (next) await tx.payoutAccount.update({ where: { id: next.id }, data: { isDefault: true } });
    await logSeller(tx, { userId, scope: "account", refKey: account.id, action: "removed", note: `${account.method} ${account.accountNumber.slice(-4)}` });
  });
  return jsonOk({ ok: true });
}
