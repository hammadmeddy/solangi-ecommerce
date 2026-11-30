import { prisma } from "@/lib/db";
import { deliver, type Message } from "@/lib/decision-mail";

/**
 * Customer notifications: one row per alert (shown under the bell and on
 * /account/notifications) plus, if the customer allows it, an email.
 *
 * The text of in-app alerts is built in the browser from `type` + `data`,
 * so it follows the language the customer is viewing in. Emails are English.
 */

export type NotificationData =
  | { type: "order_placed"; order: string; totalPkr: number }
  | { type: "order_status"; order: string; status: string; tracking?: string }
  | { type: "return_update"; order: string; status: string; refundPkr?: number; note?: string }
  | { type: "ticket_reply"; ticket: string; subject: string }
  | { type: "review_update"; product: string; productId: string; status: string };

function linkFor(n: NotificationData) {
  switch (n.type) {
    case "order_placed":
    case "order_status":
      return "/account/orders";
    case "return_update":
      return "/account/returns";
    case "ticket_reply":
      return `/account/support?t=${n.ticket}`;
    case "review_update":
      return `/product/${n.productId}`;
  }
}

function money(pkr: number) {
  return `Rs ${pkr.toLocaleString("en-PK")}`;
}

const STATUS_WORDS: Record<string, string> = {
  packed: "is packed and will ship soon",
  shipped: "has shipped",
  delivered: "was delivered",
  cancelled: "was cancelled",
};

function emailFor(n: NotificationData): Message | null {
  switch (n.type) {
    case "order_placed":
      return {
        subject: `Order ${n.order} confirmed`,
        heading: `Thank you, your order ${n.order} is placed`,
        lines: [
          `Total: ${money(n.totalPkr)}, cash on delivery.`,
          "We'll email you again when it ships.",
        ],
        cta: { label: "View your order", path: "/en/account/orders" },
      };
    case "order_status": {
      const words = STATUS_WORDS[n.status];
      if (!words) return null;
      return {
        subject: `Order ${n.order} ${words}`,
        heading: `Your order ${n.order} ${words}`,
        lines: n.tracking ? [`Tracking: ${n.tracking}`] : [],
        cta: { label: "Track your order", path: "/en/account/orders" },
      };
    }
    case "return_update": {
      const lines: Record<string, string> = {
        approved: `Your return for order ${n.order} is approved.${
          n.refundPkr ? ` Refund amount: ${money(n.refundPkr)}.` : ""
        }`,
        rejected: `We couldn't accept the return for order ${n.order}.`,
        refunded: `We have refunded ${money(n.refundPkr ?? 0)} for order ${n.order}.`,
      };
      if (!lines[n.status]) return null;
      return {
        subject: `Return update for order ${n.order}`,
        heading: "Update on your return",
        lines: [lines[n.status]],
        note: n.note || null,
        cta: { label: "View your returns", path: "/en/account/returns" },
      };
    }
    case "ticket_reply":
      return {
        subject: `Reply to your support request ${n.ticket}`,
        heading: "Solangi support replied",
        lines: [`About: ${n.subject}`],
        cta: { label: "Read the reply", path: `/en/account/support?t=${n.ticket}` },
      };
    case "review_update":
      return null;
  }
}

/** Saves the alert and emails it when the customer has order emails switched on. Never throws. */
export async function notify(userId: string | null | undefined, n: NotificationData) {
  if (!userId) return;
  try {
    const { type, ...data } = n;
    await prisma.notification.create({
      data: { userId, type, data: JSON.stringify(data), link: linkFor(n) },
    });
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true, emailOrderUpdates: true, status: true },
    });
    const mail = emailFor(n);
    if (!mail || !user || user.status !== "active" || !user.emailOrderUpdates) return;
    // Don't make the person who triggered this wait on the mail server.
    void deliver({ name: user.name, email: user.email }, mail);
  } catch (err) {
    console.error("[notify] failed", n.type, err);
  }
}
