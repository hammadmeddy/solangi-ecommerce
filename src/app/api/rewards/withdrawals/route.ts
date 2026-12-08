import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { CoinError, coinSettings, coinsToPkr, postCoins } from "@/lib/coins";
import { toClientCoinWithdrawal } from "@/lib/coin-withdrawals";
import { checkPayoutAccount, normalizeAccountNumber, payoutAccountFields } from "@/lib/payout-account";
import { logActivity } from "@/lib/activity";

const bodySchema = z
  .object({ coins: z.number().int().positive(), ...payoutAccountFields })
  .superRefine(checkPayoutAccount);

/**
 * Cash out SBI Coins. The coins are held at once (pending) and come back if
 * the admin rejects. Cashing out never lowers lifetime coins or the rank.
 */
export async function POST(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the cash-out details", 400);
  const input = parsed.data;

  const s = await coinSettings();
  if (input.coins < s.minCoinWithdrawal) {
    return jsonError(`You can cash out from ${s.minCoinWithdrawal.toLocaleString("en-PK")} coins`, 400);
  }
  const { coins, valuePkr } = coinsToPkr(input.coins, s.coinValuePaisa);
  if (valuePkr < 1) return jsonError("That is worth less than Rs 1", 400);
  const open = await prisma.coinWithdrawal.count({
    where: { userId: session.sub, status: { in: ["pending", "approved"] } },
  });
  if (open) return jsonError("You already have a cash-out in progress. Wait for it to finish first.", 409);

  let publicId = "";
  for (let attempt = 0; attempt < 5 && !publicId; attempt++) {
    const candidate = `C-${100000 + Math.floor(Math.random() * 900000)}`;
    if (!(await prisma.coinWithdrawal.findUnique({ where: { publicId: candidate } }))) publicId = candidate;
  }
  if (!publicId) return jsonError("Could not create the request, try again", 500);

  try {
    const created = await prisma.$transaction(async (tx) => {
      await postCoins(tx, {
        userId: session.sub,
        amount: -coins,
        kind: "withdrawal",
        refId: publicId,
        note: `Cash-out ${publicId}`,
      });
      return tx.coinWithdrawal.create({
        data: {
          publicId,
          userId: session.sub,
          coins,
          valuePkr,
          method: input.method,
          accountTitle: input.accountTitle,
          accountNumber: normalizeAccountNumber(input.accountNumber),
          bankName: input.method === "bank" ? (input.bankName ?? "") : "",
        },
      });
    });
    await logActivity(session.sub, "withdrawal_requested", publicId, req);
    return jsonOk({ withdrawal: toClientCoinWithdrawal(created, { full: true }) });
  } catch (err) {
    if (err instanceof CoinError) return jsonError("You don't have that many coins", 409);
    throw err;
  }
}
