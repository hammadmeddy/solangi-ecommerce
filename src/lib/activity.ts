import { prisma } from "@/lib/db";

export type ActivityAction =
  | "login"
  | "logout_all"
  | "profile"
  | "settings"
  | "address"
  | "order_placed"
  | "order_cancelled"
  | "return_requested"
  | "ticket_opened"
  | "review"
  | "withdrawal_requested";

function clientIp(req?: Request) {
  if (!req) return "";
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "").trim().slice(0, 64);
}

/** Records something the user did, for their Activity history. Never throws. */
export async function logActivity(
  userId: string,
  action: ActivityAction,
  detail = "",
  req?: Request,
) {
  try {
    await prisma.activityLog.create({
      data: { userId, action, detail: detail.slice(0, 240), ip: clientIp(req) },
    });
  } catch (err) {
    console.error("[activity] could not log", action, err);
  }
}
