import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { PayoutError, requestPayout, toClientPayout } from "@/lib/seller-payouts";

const schema = z.object({ accountId: z.string().min(1), amountPkr: z.number().int().positive().max(1_000_000_000) });

/** A seller asks for money from their available balance. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter the amount and choose an account", 400);
  try {
    const payout = await requestPayout(gate.session.sub, parsed.data.accountId, parsed.data.amountPkr);
    return jsonOk({ payout: toClientPayout(payout) }, { status: 201 });
  } catch (err) {
    if (err instanceof PayoutError) return jsonError(err.message, 409);
    console.error(err);
    return jsonError("Could not request the withdrawal", 500);
  }
}
