import { prisma } from "@/lib/db";
import { sellerPrefs } from "@/lib/seller-prefs";
import { deliver, type Message } from "@/lib/decision-mail";

/**
 * Customer notifications: one row per alert (shown under the bell and on
 * /account/notifications) plus, if the customer allows it, an email.
 *
 * The text of in-app alerts is built in the browser from `type` + `data`,
 * so it follows the language the customer is viewing in. Emails are English.
 */

/** What a seller's notification is about; decides the page it opens. */
export type SellerNews =
  | "listing" | "type" | "model" | "order" | "stock" | "payout" | "account" | "return" | "rank" | "campaign" | "coupon";

export type NotificationData =
  | { type: "order_placed"; order: string; totalPkr: number; walletPaidPkr?: number }
  | { type: "order_status"; order: string; status: string; tracking?: string; note?: string }
  | { type: "return_update"; order: string; status: string; refundPkr?: number; note?: string; method?: string }
  | { type: "wallet_credit"; amountPkr: number; kind: string; note?: string }
  | { type: "coins_earned"; order: string; coins: number }
  | { type: "referral_bonus"; coins: number; role: "referrer" | "referee" }
  | { type: "rank_up"; level: number; name: string; rewardPkr: number; gift?: string }
  | { type: "reward_update"; level: number; name: string; status: string; rewardPkr: number; gift?: string; note?: string }
  | { type: "coin_withdrawal_update"; withdrawal: string; status: string; coins: number; valuePkr: number; note?: string }
  | { type: "withdrawal_update"; withdrawal: string; status: string; amountPkr: number; note?: string }
  | { type: "ticket_reply"; ticket: string; subject: string }
  | { type: "review_update"; product: string; productId: string; status: string }
  /** For sellers: a decision on a listing, business type or model, a new order, or low stock */
  | { type: "seller_update"; what: SellerNews; name: string; status: string; note?: string; left?: number; amountPkr?: number }
  /** A message from Solangi to sellers */
  | { type: "announcement"; title: string; body: string }
  /** An offer from Solangi to customers; see /api/admin/announcements */
  | { type: "promotion"; title: string; body: string; link: string }
  | { type: "security"; event: "password" | "phone" | "email"; value?: string };

function linkFor(n: NotificationData) {
  switch (n.type) {
    case "order_placed":
    case "order_status":
      return "/account/orders";
    case "return_update":
      return "/account/returns";
    case "wallet_credit":
    case "withdrawal_update":
      return "/account/wallet";
    case "coins_earned":
    case "referral_bonus":
    case "rank_up":
    case "reward_update":
    case "coin_withdrawal_update":
      return "/account/rewards";
    case "ticket_reply":
      return `/account/support?t=${n.ticket}`;
    case "review_update":
      return `/product/${n.productId}`;
    case "seller_update":
      return { listing: "/seller/listings", stock: "/seller/listings", order: "/seller/orders", type: "/seller/business", model: "/seller/models", payout: "/seller/earnings", account: "/seller/earnings", return: "/seller/returns", rank: "/seller/rank", campaign: "/seller/marketing", coupon: "/seller/marketing" }[n.what];
    case "announcement":
      return "/seller/notifications";
    case "promotion":
      return n.link;
    case "security":
      return "/account/settings";
  }
}

const SECURITY_LINES: Record<string, (value?: string) => { subject: string; line: string }> = {
  password: () => ({ subject: "Your Solangi password was changed", line: "The password for your Solangi account was just changed." }),
  phone: (v) => ({ subject: "Your Solangi mobile number was changed", line: `You now sign in with the mobile number ${v ?? ""}.` }),
  email: (v) => ({ subject: "Your Solangi email was changed", line: `Codes and password links now go to ${v ?? "a new address"}.` }),
};

function money(pkr: number) {
  return `Rs ${pkr.toLocaleString("en-PK")}`;
}

const STATUS_WORDS: Record<string, string> = {
  accepted: "is confirmed by the seller",
  part_cancelled: "was changed: some items are cancelled",
  out_for_delivery: "is out for delivery",
  failed: "could not be delivered this time",
  cancel_declined: "can't be cancelled any more",
  packed: "is packed and will ship soon",
  shipped: "has shipped",
  delivered: "was delivered",
  cancelled: "was cancelled",
};

/** Emails for money, orders and rank news. Stock and listing news stay in the panel. */
function sellerMail(n: Extract<NotificationData, { type: "seller_update" }>): Message | null {
  const amount = n.amountPkr ? ` (${money(n.amountPkr)})` : "";
  const heads: Record<string, string> = {
    order_new: `New order ${n.name}: accept it in your seller panel`,
    order_cancel_requested: `The customer asked to cancel order ${n.name}`,
    order_cancelled: `Order ${n.name} was cancelled`,
    return_requested: `A customer asked to return order ${n.name}`,
    return_approved: `The return for order ${n.name} is approved`,
    return_rejected: `The return for order ${n.name} was not accepted`,
    return_refunded: `Order ${n.name} was refunded`,
    payout_approved: `Your withdrawal ${n.name}${amount} is approved`,
    payout_paid: `Your withdrawal ${n.name}${amount} is paid`,
    payout_rejected: `Your withdrawal ${n.name}${amount} was not approved`,
    payout_failed: `Your withdrawal ${n.name}${amount} could not be sent`,
    payout_reversed: `Your withdrawal ${n.name}${amount} was reversed`,
    account_verified: `Your payout account ending ${n.name} is verified`,
    account_rejected: `Your payout account ending ${n.name} was not accepted`,
    rank_reached: `You reached ${n.name}`,
    rank_approved: `Your ${n.name} reward is approved${amount}`,
    rank_rejected: `Your ${n.name} reward was not approved`,
  };
  const heading = heads[`${n.what}_${n.status}`];
  if (!heading) return null;
  return { subject: heading, heading, lines: [], note: n.note || null, cta: { label: "Open your seller panel", path: `/en${linkFor(n)}` } };
}

function emailFor(n: NotificationData): Message | null {
  switch (n.type) {
    case "security": {
      const { subject, line } = SECURITY_LINES[n.event](n.value);
      return {
        subject,
        heading: subject,
        lines: [line, "If this wasn't you, use “Forgot password” right away and contact Solangi support."],
        cta: { label: "Open Settings & security", path: "/en/account/settings" },
      };
    }
    case "order_placed":
      return {
        subject: `Order ${n.order} confirmed`,
        heading: `Thank you, your order ${n.order} is placed`,
        lines: [
          n.walletPaidPkr && n.walletPaidPkr >= n.totalPkr
            ? `Total: ${money(n.totalPkr)}, paid from your Solangi wallet.`
            : n.walletPaidPkr
              ? `Total: ${money(n.totalPkr)}. ${money(n.walletPaidPkr)} paid from your wallet; pay ${money(n.totalPkr - n.walletPaidPkr)} cash on delivery.`
              : `Total: ${money(n.totalPkr)}, cash on delivery.`,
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
        note: n.note || null,
        cta: { label: "Track your order", path: "/en/account/orders" },
      };
    }
    case "return_update": {
      const lines: Record<string, string> = {
        approved: `Your return for order ${n.order} is approved.${
          n.refundPkr ? ` Refund amount: ${money(n.refundPkr)}.` : ""
        }`,
        rejected: `We couldn't accept the return for order ${n.order}.`,
        refunded:
          n.method === "wallet"
            ? `We have added ${money(n.refundPkr ?? 0)} to your Solangi wallet for order ${n.order}.`
            : `We have refunded ${money(n.refundPkr ?? 0)} for order ${n.order}.`,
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
    case "promotion": // sent in bulk, only to those who asked for offers by email
      return null;
    case "announcement":
      return { subject: n.title, heading: n.title, lines: n.body.split(/\n+/), cta: { label: "Open your seller panel", path: "/en/seller/notifications" } };
    case "seller_update": {
      const news = sellerMail(n);
      if (news) return news;
      if (n.what !== "type" && n.what !== "model") return null; // listings have their own email
      const what = n.what === "type" ? `${n.name} seller type` : `${n.name} marketplace model`;
      const words: Record<string, string> = {
        approved: "is approved",
        rejected: "was not approved",
        info_required: "needs more information",
        suspended: "is suspended",
        removed: "was removed",
      };
      if (!words[n.status]) return null;
      return {
        subject: `Your ${what} ${words[n.status]}`,
        heading: `Your ${what} ${words[n.status]}`,
        lines: [],
        note: n.note || null,
        cta: { label: "Open your seller panel", path: n.what === "type" ? "/en/seller/business" : "/en/seller/models" },
      };
    }
    case "coins_earned":
    case "referral_bonus":
      return null;
    case "rank_up":
      return {
        subject: `You reached ${n.name} on Solangi`,
        heading: `Congratulations, you're now ${n.name}`,
        lines:
          n.rewardPkr || n.gift
            ? [
                `Your reward: ${[n.rewardPkr ? money(n.rewardPkr) : "", n.gift ?? ""].filter(Boolean).join(" + ")}.`,
                "Our team will confirm it shortly; cash goes to your Solangi wallet.",
              ]
            : ["Thank you for shopping with Solangi."],
        cta: { label: "See your rewards", path: "/en/account/rewards" },
      };
    case "reward_update": {
      const what = [n.rewardPkr ? money(n.rewardPkr) : "", n.gift ?? ""].filter(Boolean).join(" + ");
      const lines: Record<string, string> = {
        approved: n.gift
          ? `Your ${n.name} reward is approved${n.rewardPkr ? `: ${money(n.rewardPkr)} is in your wallet` : ""}. We'll send your gift (${n.gift}) soon.`
          : `Your ${n.name} reward of ${money(n.rewardPkr)} has been added to your Solangi wallet.`,
        completed: n.gift ? `Your ${n.name} gift (${n.gift}) has been delivered.` : `Your ${n.name} reward (${what}) is complete.`,
        rejected: `We couldn't give the ${n.name} reward.`,
      };
      if (!lines[n.status]) return null;
      return {
        subject: `Your ${n.name} reward`,
        heading: `Update on your ${n.name} reward`,
        lines: [lines[n.status]],
        note: n.note || null,
        cta: { label: "See your rewards", path: "/en/account/rewards" },
      };
    }
    case "coin_withdrawal_update": {
      const lines: Record<string, string> = {
        approved: `Your request to cash out ${n.coins.toLocaleString("en-PK")} SBI Coins (${money(n.valuePkr)}) is approved and will be sent soon.`,
        completed: `We've sent ${money(n.valuePkr)} for ${n.coins.toLocaleString("en-PK")} SBI Coins to your account.`,
        rejected: `We couldn't cash out ${n.coins.toLocaleString("en-PK")} SBI Coins. They are back in your balance.`,
      };
      if (!lines[n.status]) return null;
      return {
        subject: `SBI Coins cash-out ${n.withdrawal}`,
        heading: "Update on your SBI Coins cash-out",
        lines: [lines[n.status]],
        note: n.note || null,
        cta: { label: "Open My SBI Coins", path: "/en/account/rewards" },
      };
    }
    case "wallet_credit":
      return {
        subject: `${money(n.amountPkr)} added to your Solangi wallet`,
        heading: `${money(n.amountPkr)} added to your wallet`,
        lines: ["You can spend it at checkout or withdraw it."],
        note: n.note || null,
        cta: { label: "Open your wallet", path: "/en/account/wallet" },
      };
    case "withdrawal_update":
      return n.status === "paid"
        ? {
            subject: `Withdrawal ${n.withdrawal} paid`,
            heading: `We've sent ${money(n.amountPkr)} to your account`,
            lines: ["It can take a few hours to show in your account."],
            note: n.note || null,
            cta: { label: "Open your wallet", path: "/en/account/wallet" },
          }
        : {
            subject: `Withdrawal ${n.withdrawal} couldn't be paid`,
            heading: "Your withdrawal was not paid",
            lines: [`${money(n.amountPkr)} is back in your Solangi wallet.`],
            note: n.note || null,
            cta: { label: "Open your wallet", path: "/en/account/wallet" },
          };
  }
}

/**
 * Saves the alert and emails it when the customer has order emails switched on.
 * Security alerts are always emailed, to `opts.emailTo` when given (the old
 * address after an email change). Never throws.
 */
export async function notify(userId: string | null | undefined, n: NotificationData, opts: { emailTo?: string | null } = {}) {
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
    const always = n.type === "security";
    if (!mail || !user || user.status !== "active" || (!user.emailOrderUpdates && !always)) return;
    if (n.type === "seller_update") {
      const store = await prisma.sellerStore.findUnique({ where: { userId }, select: { prefs: true } });
      const prefs = sellerPrefs(store?.prefs);
      if (n.what === "order" || n.what === "return" ? !prefs.emailOrders : n.what === "payout" || n.what === "account" ? !prefs.emailMoney : !prefs.emailOther) return;
    }
    if (!always) {
      const site = await prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { notifyByEmail: true } });
      if (site && !site.notifyByEmail) return;
    }
    // Don't make the person who triggered this wait on the mail server.
    void deliver({ name: user.name, email: opts.emailTo ?? user.email }, mail);
  } catch (err) {
    console.error("[notify] failed", n.type, err);
  }
}

/** Sends the alerts for coins earned, referral bonuses and rank-ups. */
export async function notifyCoinEvents(events: import("@/lib/coins").CoinEvents) {
  if (events.earned) {
    await notify(events.earned.userId, { type: "coins_earned", order: events.earned.order, coins: events.earned.coins });
  }
  if (events.referral) {
    const r = events.referral;
    if (r.referrerCoins > 0) await notify(r.referrerId, { type: "referral_bonus", coins: r.referrerCoins, role: "referrer" });
    if (r.refereeCoins > 0) await notify(r.refereeId, { type: "referral_bonus", coins: r.refereeCoins, role: "referee" });
  }
  for (const up of events.rankUps) {
    await notify(up.userId, { type: "rank_up", level: up.level, name: up.name, rewardPkr: up.rewardPkr, gift: up.gift || undefined });
  }
}
