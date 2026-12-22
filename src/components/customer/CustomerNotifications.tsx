"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { apiGet, apiSend } from "@/lib/api-client";
import { NOTE_GROUPS, type NoteGroup } from "@/lib/notification-groups";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, FilterTabs, ghostBtn } from "@/components/admin/AdminBits";
import { CustomerShell } from "./CustomerShell";

const PAGE = 50;

type Note = {
  id: string;
  type: string;
  data: Record<string, string | number | undefined>;
  link: string;
  read: boolean;
  createdAt: string;
};

export function CustomerNotifications() {
  const t = useTranslations("Customer");
  return (
    <CustomerShell title={t("notificationsTitle")} subtitle={t("notificationsSub")}>
      <NotificationList groups />
    </CustomerShell>
  );
}

/** The alerts themselves, for the customer account and the seller panel. */
export function NotificationList({ groups = false }: { groups?: boolean }) {
  const t = useTranslations("Customer");
  const to = useTranslations("Ops");
  const tn = useTranslations("Member");
  const [group, setGroup] = useState<NoteGroup | "">("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [more, setMore] = useState(false);
  const tm = useTranslations("Market");
  const { format } = useCurrency();
  const [rows, setRows] = useState<Note[] | null>(null);
  const [error, setError] = useState("");

  // Switching tabs quickly: only the newest answer is shown.
  const request = useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const d = await apiGet<{ notifications: Note[] }>(`/api/notifications?group=${group}${unreadOnly ? "&unread=1" : ""}`);
      if (id !== request.current) return;
      setError("");
      setRows(d.notifications);
      setMore(d.notifications.length === PAGE);
    } catch {
      setError(t("loadFailed"));
    }
  }, [t, unreadOnly, group]);

  async function loadMore() {
    const last = rows?.at(-1);
    if (!last) return;
    const d = await apiGet<{ notifications: Note[] }>(`/api/notifications?group=${group}&before=${encodeURIComponent(last.createdAt)}${unreadOnly ? "&unread=1" : ""}`).catch(() => null);
    if (!d) return setError(t("loadFailed"));
    setRows((cur) => [...(cur ?? []), ...d.notifications]);
    setMore(d.notifications.length === PAGE);
  }

  async function remove(id: string) {
    try {
      await apiSend("DELETE", "/api/notifications", { ids: [id] });
      setRows((cur) => cur?.filter((n) => n.id !== id) ?? cur);
      window.dispatchEvent(new Event("solangi:notifications-read"));
    } catch {
      setError(t("saveFailed"));
    }
  }

  useEffect(() => {
    void load();
  }, [load]);

  async function markAll() {
    const shown = rows?.filter((n) => !n.read).map((n) => n.id) ?? [];
    // On one tab, only that tab's alerts (at most 100 at a time).
    for (let i = 0; i < (group ? shown.length : 1); i += 100) await apiSend("PATCH", "/api/notifications", group ? { ids: shown.slice(i, i + 100) } : { all: true }).catch(() => undefined);
    setRows((cur) => cur?.map((n) => ({ ...n, read: true })) ?? cur);
    window.dispatchEvent(new Event("solangi:notifications-read"));
  }

  async function markOne(id: string) {
    await apiSend("PATCH", "/api/notifications", { ids: [id] }).catch(() => undefined);
    window.dispatchEvent(new Event("solangi:notifications-read"));
  }

  function text(n: Note) {
    const d = n.data;
    const status = String(d.status ?? "");
    switch (n.type) {
      case "order_placed":
        return t("notif.order_placed", { order: String(d.order), total: format(Number(d.totalPkr ?? 0)) });
      case "order_status":
        return (
          t("notif.order_status", { order: String(d.order), status: t(`status.${status}`) }) +
          (d.note ? ` · ${d.note}` : "") +
          (d.tracking ? ` · ${t("trackingLabel")}: ${d.tracking}` : "")
        );
      case "return_update":
        return status === "refunded" && d.method === "wallet"
          ? t("notif.return_refunded_wallet", { order: String(d.order), amount: format(Number(d.refundPkr ?? 0)) })
          : t("notif.return_update", { order: String(d.order), status: t(`returnStatus.${status}`) });
      case "ticket_reply":
        return t("notif.ticket_reply", { ticket: String(d.ticket), subject: String(d.subject ?? "") });
      case "coins_earned":
        return t("notif.coins_earned", { coins: Number(d.coins ?? 0), order: String(d.order ?? "") });
      case "referral_bonus":
        return t(d.role === "referrer" ? "notif.referral_referrer" : "notif.referral_referee", {
          coins: Number(d.coins ?? 0),
        });
      case "rank_up":
        return t("notif.rank_up", { rank: String(d.name ?? "") });
      case "reward_update":
        return t(`notif.reward_${status}`, {
          rank: String(d.name ?? ""),
          amount: format(Number(d.rewardPkr ?? 0)),
          gift: String(d.gift ?? ""),
        });
      case "coin_withdrawal_update":
        return t(`notif.cashout_${status}`, {
          coins: Number(d.coins ?? 0).toLocaleString(),
          amount: format(Number(d.valuePkr ?? 0)),
        });
      case "wallet_credit":
        return t("notif.wallet_credit", { amount: format(Number(d.amountPkr ?? 0)) });
      case "withdrawal_update":
        return t(status === "paid" ? "notif.withdrawal_paid" : "notif.withdrawal_rejected", {
          amount: format(Number(d.amountPkr ?? 0)),
          id: String(d.withdrawal ?? ""),
        });
      case "review_update":
        return t(status === "approved" ? "notif.review_approved" : "notif.review_rejected", {
          product: String(d.product ?? ""),
        });
      case "seller_update": {
        const key = `notif.${d.what}_${status}`;
        // Types and listings carry their saved name; models a short code.
        return tm.has(key) ? tm(key, { name: String(d.name ?? ""), n: Number(d.left ?? 0) }) + (d.note ? ` · ${d.note}` : "") : String(d.name ?? n.type);
      }
      case "announcement":
      case "promotion":
        return `${d.title}: ${d.body}`;
      case "security":
        return d.event === "phone"
          ? t("notif.security_phone", { value: String(d.value ?? "") })
          : d.event === "email"
            ? t("notif.security_email", { value: String(d.value ?? "") })
            : t("notif.security_password");
      default:
        return n.type;
    }
  }

  const unread = rows?.filter((n) => !n.read).length ?? 0;

  return (
    <>
      {groups ? (
        <FilterTabs<NoteGroup | "">
          value={group}
          onChange={setGroup}
          options={[{ value: "", label: tn("groupAll") }, ...(Object.keys(NOTE_GROUPS) as NoteGroup[]).map((g) => ({ value: g, label: tn(`group.${g}`) }))]}
        />
      ) : null}
      <label className="mb-3 flex w-fit items-center gap-2 text-sm">
        <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
        {to("unreadOnly")}
      </label>
      {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
      {!rows ? (
        error ? null : <PremiumLoader variant="panel" label={t("loading")} />
      ) : rows.length === 0 ? (
        <EmptyState>{t("notificationsEmpty")}</EmptyState>
      ) : (
        <>
          {unread ? (
            <button type="button" className={`${ghostBtn} mb-3`} onClick={() => void markAll()}>
              {t("markAllRead")}
            </button>
          ) : null}
          <ul className="grid gap-2">
            {rows.map((n) => (
              <li key={n.id} className="flex items-start gap-2">
                <Link
                  href={n.link || "/account"}
                  onClick={() => {
                    if (!n.read) void markOne(n.id);
                  }}
                  className={`flex min-w-0 flex-1 gap-3 rounded-xl border px-4 py-3 text-sm transition hover:border-[var(--teal)] ${
                    n.read
                      ? "border-[var(--line)] bg-white/60 text-[var(--ink-soft)]"
                      : "border-[var(--teal)] bg-[var(--teal-soft)] font-medium"
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-[var(--teal)]"}`}
                    aria-hidden="true"
                  />
                  <span className="grid gap-0.5">
                    <span>{text(n)}</span>
                    <span className="text-xs font-normal text-[var(--muted)]">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </span>
                </Link>
                <button type="button" onClick={() => void remove(n.id)} aria-label={to("deleteAlert")} title={to("deleteAlert")} className="rounded-full px-2.5 py-2.5 text-[var(--muted)] hover:text-[var(--sale)]">
                  ✕
                </button>
              </li>
            ))}
          </ul>
          {more ? (
            <button type="button" className={`${ghostBtn} mt-3`} onClick={() => void loadMore()}>
              {to("showOlder")}
            </button>
          ) : null}
        </>
      )}
    </>
  );
}
