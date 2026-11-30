import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { toClientReturn } from "@/lib/returns";
import { notify } from "@/lib/notify";

const bodySchema = z.object({
  action: z.enum(["approve", "reject", "refunded"]),
  refundPkr: z.number().int().min(0).optional(),
  note: z.string().trim().max(500).optional(),
});

const ALLOWED_FROM: Record<string, string[]> = {
  approve: ["requested"],
  reject: ["requested", "approved"],
  refunded: ["approved"],
};

/**
 * requested → approved (refund amount set) → refunded (money sent by hand).
 * requested or approved → rejected (a note is required).
 * A refunded order drops out of the seller's earnings.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid return update", 400);
  const { action, note } = parsed.data;

  const { id } = await ctx.params;
  const existing = await prisma.returnRequest.findUnique({
    where: { id },
    include: { order: { select: { publicId: true, totalPkr: true, summary: true } } },
  });
  if (!existing) return jsonError("Return not found", 404);
  if (!ALLOWED_FROM[action].includes(existing.status)) {
    return jsonError(`This return is already ${existing.status}`, 409);
  }
  if (action === "reject" && !note) return jsonError("Give the customer a reason", 400);

  const refundPkr = parsed.data.refundPkr ?? existing.refundPkr;
  if (refundPkr > existing.order.totalPkr) {
    return jsonError("The refund can't be more than the order total", 400);
  }

  const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "refunded";
  const updated = await prisma.returnRequest.update({
    where: { id },
    data: { status, refundPkr, ...(note !== undefined ? { adminNote: note } : {}) },
    include: {
      order: { select: { publicId: true, totalPkr: true, summary: true } },
      user: { select: { name: true, phone: true, email: true } },
    },
  });

  await notify(existing.userId, {
    type: "return_update",
    order: existing.order.publicId,
    status,
    refundPkr,
    note: note || undefined,
  });
  return jsonOk({ return: toClientReturn(updated) });
}
