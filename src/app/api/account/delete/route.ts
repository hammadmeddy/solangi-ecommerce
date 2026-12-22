import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { clearSessionCookie } from "@/lib/session";

const bodySchema = z.object({ confirm: z.literal("DELETE") });

/**
 * Deletes a customer's account. Orders stay for the shop's records but lose
 * the person's name and contact details; addresses, wishlist, cart,
 * notifications and activity are removed. The phone number is freed, so it
 * can register again as a new account.
 */
export async function POST(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  if (!bodySchema.safeParse(await req.json().catch(() => null)).success) {
    return jsonError('Type DELETE to confirm', 400);
  }
  if (session.role !== "customer") {
    return jsonError("Seller and admin accounts can't be deleted here. Contact Solangi support.", 403);
  }
  const open = await prisma.order.count({
    where: { userId: session.sub, status: { in: ["placed", "packed", "shipped"] } },
  });
  if (open > 0) {
    return jsonError("You have orders on the way. Delete your account after they arrive.", 409);
  }
  const [me, pendingWithdrawals] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.sub }, select: { walletBalancePkr: true } }),
    prisma.withdrawalRequest.count({ where: { userId: session.sub, status: "requested" } }),
  ]);
  if ((me?.walletBalancePkr ?? 0) > 0 || pendingWithdrawals > 0) {
    return jsonError("Your wallet still has money. Withdraw or spend it before deleting your account.", 409);
  }

  const id = session.sub;
  await prisma.$transaction([
    prisma.address.deleteMany({ where: { userId: id } }),
    prisma.wishlistItem.deleteMany({ where: { userId: id } }),
    prisma.cartItem.deleteMany({ where: { userId: id } }),
    prisma.userAvatar.deleteMany({ where: { userId: id } }),
    prisma.notification.deleteMany({ where: { userId: id } }),
    prisma.activityLog.deleteMany({ where: { userId: id } }),
    // A former seller: CNIC copies, certificates and business information go too.
    prisma.sellerType.deleteMany({ where: { userId: id } }),
    prisma.sellerModel.deleteMany({ where: { userId: id } }),
    prisma.sellerHistory.deleteMany({ where: { userId: id } }),
    prisma.order.updateMany({
      where: { userId: id },
      data: { customerName: "Deleted customer", phone: null, addressLabel: "Removed", billingLabel: "" },
    }),
    prisma.user.update({
      where: { id },
      data: {
        status: "deleted",
        name: "Deleted customer",
        email: null,
        city: null,
        occupation: null,
        gender: null,
        birthDate: null,
        cnic: null,
        phone: `deleted-${id}`,
        emailOrderUpdates: false,
        emailOffers: false,
        sessionVersion: { increment: 1 },
      },
    }),
  ]);
  await clearSessionCookie();
  return jsonOk({ ok: true });
}
