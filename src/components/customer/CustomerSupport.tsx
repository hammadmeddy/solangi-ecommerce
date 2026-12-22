"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { apiGet, apiPost } from "@/lib/api-client";
import { useCustomer } from "@/components/providers/CustomerProvider";
import { useToast } from "@/components/ui/Toaster";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, ghostBtn, inputClass, primaryBtn, StatusPill } from "@/components/admin/AdminBits";
import { PictureInput, TicketThread } from "@/components/support/TicketThread";
import type { ClientTicket } from "@/lib/support";
import { CustomerShell } from "./CustomerShell";

const CATEGORIES = ["order", "payment", "product", "account", "complaint", "other"] as const;
const SELLER_CATEGORIES = ["order", "withdrawal", "product", "verification", "marketing", "account", "technical", "complaint", "other"] as const;
type Category = (typeof CATEGORIES)[number] | (typeof SELLER_CATEGORIES)[number];
const PRIORITIES = ["low", "medium", "high", "urgent"] as const;

export function CustomerSupport() {
  const t = useTranslations("Support");
  const { orders } = useCustomer();
  return (
    <CustomerShell title={t("title")} subtitle={t("sub")}>
      <SupportCenter orders={orders} />
    </CustomerShell>
  );
}

/** Support requests for customers, and for sellers with their own subjects and a priority. */
export function SupportCenter({ orders, seller }: { orders: { id: string; placedAt: string }[]; seller?: boolean }) {
  const t = useTranslations("Support");
  const tc = useTranslations("Customer");
  const toast = useToast();
  const [image, setImage] = useState("");
  const [tickets, setTickets] = useState<ClientTicket[] | null>(null);
  const [openTicket, setOpenTicket] = useState<ClientTicket | null>(null);
  const [composing, setComposing] = useState(false);
  const [form, setForm] = useState({ subject: "", category: "order" as Category, priority: "medium", order: "", body: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await apiGet<{ tickets: ClientTicket[] }>("/api/support");
      setTickets(d.tickets);
    } catch {
      setError(tc("loadFailed"));
    }
  }, [tc]);

  const show = useCallback(async (id: string) => {
    try {
      const d = await apiGet<{ ticket: ClientTicket }>(`/api/support/${id}`);
      setOpenTicket(d.ticket);
      setComposing(false);
    } catch {
      toast.error(t("notFound"));
    }
  }, [t, toast]);

  // Links like ?t=T-123456 (from an alert) or ?order=SE-123456 (from an order).
  useEffect(() => {
    void load();
    const params = new URLSearchParams(window.location.search);
    const ticket = params.get("t");
    const order = params.get("order");
    if (ticket) void show(ticket);
    else if (order) {
      setForm((f) => ({ ...f, order, category: "order" }));
      setComposing(true);
    }
  }, [load, show]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<{ ticket: ClientTicket }>("/api/support", {
        subject: form.subject.trim(),
        category: form.category,
        body: form.body.trim(),
        ...(seller ? { priority: form.priority } : {}),
        ...(image ? { imageDataUrl: image } : {}),
        ...(form.order ? { order: form.order } : {}),
      });
      toast.success(t("created", { id: res.ticket.id }));
      setForm({ subject: "", category: "order", priority: "medium", order: "", body: "" });
      setImage("");
      setOpenTicket(res.ticket);
      setComposing(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {openTicket ? (
        <div className="grid gap-4">
          <button type="button" className="w-fit text-sm font-semibold text-[var(--teal)] hover:underline" onClick={() => setOpenTicket(null)}>
            ← {t("back")}
          </button>
          <h2 className="font-display text-xl font-semibold">{openTicket.subject}</h2>
          <TicketThread
            ticket={openTicket}
            onChange={(next) => {
              setOpenTicket(next);
              void load();
            }}
          />
        </div>
      ) : (
        <div className="grid gap-5">
          {composing ? (
            <form onSubmit={create} className="grid gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-4">
              <h2 className="font-display text-lg font-semibold">{t("newTitle")}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-medium">
                  {t("categoryLabel")}
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as typeof form.category })}
                    className={inputClass}
                  >
                    {(seller ? SELLER_CATEGORIES : CATEGORIES).map((c) => (
                      <option key={c} value={c}>
                        {t(`category.${c}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  {t("orderLabel")}
                  <select value={form.order} onChange={(e) => setForm({ ...form, order: e.target.value })} className={inputClass}>
                    <option value="">{t("noOrder")}</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.id} · {o.placedAt}
                      </option>
                    ))}
                  </select>
                </label>
                {seller ? (
                  <label className="grid gap-1 text-xs font-medium">
                    {t("priorityLabel")}
                    <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={inputClass}>
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {t(`priority.${p}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
              <label className="grid gap-1 text-xs font-medium">
                {t("subjectLabel")}
                <input
                  required
                  minLength={4}
                  maxLength={120}
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="grid gap-1 text-xs font-medium">
                {t("bodyLabel")}
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                  className={inputClass}
                />
              </label>
              <PictureInput onPick={setImage} />
              {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className={primaryBtn}>
                  {t("submit")}
                </button>
                <button type="button" className={ghostBtn} onClick={() => setComposing(false)}>
                  {tc("cancelAction")}
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className={`${primaryBtn} w-fit`} onClick={() => setComposing(true)}>
              {t("newButton")}
            </button>
          )}

          {!tickets ? (
            <PremiumLoader variant="panel" label={tc("loading")} />
          ) : tickets.length === 0 ? (
            <EmptyState>{t("empty")}</EmptyState>
          ) : (
            <ul className="grid gap-2">
              {tickets.map((tk) => (
                <li key={tk.id}>
                  <button
                    type="button"
                    onClick={() => void show(tk.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 px-4 py-3 text-left text-sm hover:border-[var(--teal)]"
                  >
                    <span className="grid gap-0.5">
                      <span className="font-semibold">{tk.subject}</span>
                      <span className="text-xs text-[var(--muted)]">
                        {tk.id} · {t(`category.${tk.category}`)} · {tk.updatedAt.slice(0, 10)}
                      </span>
                    </span>
                    <StatusPill status={tk.status} label={t(`status.${tk.status}`)} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
