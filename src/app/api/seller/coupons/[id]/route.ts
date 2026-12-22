import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";

type Ctx = { params: Promise<{ id: string }> };

/** Switches the seller's coupon on or off. */
export async function PATCH(req: Request, ctx: Ctx) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const parsed = z.object({ active: z.boolean() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid coupon update", 400);
  const res = await prisma.coupon.updateMany({ where: { id: (await ctx.params).id, sellerId: gate.session.sub }, data: parsed.data });
  return res.count ? jsonOk({ ok: true }) : jsonError("Coupon not found", 404);
}
