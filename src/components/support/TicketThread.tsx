"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { apiPost, apiSend } from "@/lib/api-client";
import { useToast } from "@/components/ui/Toaster";
import { ghostBtn, inputClass, primaryBtn, StatusPill } from "@/components/admin/AdminBits";
import type { ClientTicket } from "@/lib/support";

/** One support request with its messages, a reply box and close/reopen. Used by customers and admins. */
export function TicketThread({
  ticket,
  staff,
  onChange,
}: {
  ticket: ClientTicket;
  /** Admin view: replies are labelled as staff and the customer is shown */
  staff?: boolean;
  onChange: (ticket: ClientTicket) => void;
}) {
  const t = useTranslations("Support");
  const toast = useToast();
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (reply.trim().length < 2) return;
    setBusy(true);
    try {
      const res = await apiPost<{ ticket: ClientTicket }>(`/api/support/${ticket.id}/messages`, {
        body: reply.trim(),
      });
      setReply("");
      onChange(res.ticket);
      toast.success(staff ? t("replySentStaff") : t("replySent"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: "open" | "closed") {
    setBusy(true);
    try {
      const res = await apiSend<{ ticket: ClientTicket }>("PATCH", `/api/support/${ticket.id}`, { status });
      onChange(res.ticket);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
        <StatusPill status={ticket.status} label={t(`status.${ticket.status}`)} />
        <span>
          {ticket.id} · {t(`category.${ticket.category}`)}
          {ticket.order ? ` · ${t("aboutOrder", { order: ticket.order })}` : ""}
        </span>
        {staff && ticket.customer ? (
          <span>
            · {ticket.customer.name} · {ticket.customer.phone}
            {ticket.customer.email ? ` · ${ticket.customer.email}` : ""}
          </span>
        ) : null}
      </div>

      <ol className="grid gap-2">
        {ticket.messages?.map((m) => (
          <li
            key={m.id}
            className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${
              m.fromStaff
                ? "justify-self-start border border-[var(--line)] bg-[var(--teal-soft)]"
                : "justify-self-end border border-[var(--line)] bg-white"
            }`}
          >
            <p className="mb-0.5 text-[0.7rem] font-semibold text-[var(--muted)]">
              {m.fromStaff ? t("staffName") : m.author} · {new Date(m.createdAt).toLocaleString()}
            </p>
            <p className="whitespace-pre-wrap">{m.body}</p>
          </li>
        ))}
      </ol>

      {ticket.status === "closed" ? (
        <p className="text-sm text-[var(--muted)]">
          {t("closedNote")}{" "}
          <button type="button" disabled={busy} className="font-semibold text-[var(--teal)] hover:underline" onClick={() => void setStatus("open")}>
            {t("reopen")}
          </button>
        </p>
      ) : (
        <form onSubmit={send} className="grid gap-2">
          <textarea
            rows={3}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder={staff ? t("replyPlaceholderStaff") : t("replyPlaceholder")}
            className={inputClass}
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || reply.trim().length < 2} className={primaryBtn}>
              {t("send")}
            </button>
            <button type="button" disabled={busy} className={ghostBtn} onClick={() => void setStatus("closed")}>
              {t("close")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
