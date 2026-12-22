import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { toClientPayout } from "@/lib/seller-payouts";
import { pkDateTime, printPage, rs } from "@/lib/print-doc";

const METHODS: Record<string, string> = { jazzcash: "JazzCash", easypaisa: "Easypaisa", bank: "Bank transfer" };

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const row = await prisma.payout.findFirst({
    where: { id: (await ctx.params).id, sellerId: gate.session.sub },
    include: { seller: { select: { store: { select: { name: true } } } } },
  });
  if (!row) return jsonError("Withdrawal not found", 404);
  if (row.status !== "paid") return jsonError("The receipt is ready once the money is sent", 409);
  const p = toClientPayout(row);
  return printPage({
    title: `Payment receipt ${p.ref}`,
    facts: [
      ["Paid to", row.seller.store?.name ?? ""],
      ["Account", p.method ? `${METHODS[p.method] ?? p.method} · ${p.accountTitle} · ${p.accountNumber}${p.bankName ? ` · ${p.bankName}` : ""}` : ""],
      ["Requested", pkDateTime(p.createdAt)],
      ["Paid", p.paidAt ? pkDateTime(p.paidAt) : ""],
      ["Payment reference", p.paidRef],
      ["Note", p.note],
    ],
    totals: [["Amount", rs(p.amountPkr)], ["Fee", rs(p.feePkr)], ["Sent", rs(p.sendPkr)]],
  });
}
