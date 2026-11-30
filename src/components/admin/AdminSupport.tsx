"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AdminShell } from "./AdminShell";
import { EmptyState, FilterTabs, StatusPill } from "./AdminBits";
import { apiGet } from "@/lib/api-client";
import { useToast } from "@/components/ui/Toaster";
import { TicketThread } from "@/components/support/TicketThread";
import type { ClientTicket } from "@/lib/support";

type Filter = "" | "open" | "answered" | "closed";

export function AdminSupport() {
  const t = useTranslations("Admin");
  const ts = useTranslations("Support");
  const toast = useToast();
  const [all, setAll] = useState<ClientTicket[]>([]);
  const [filter, setFilter] = useState<Filter>("open");
  const [current, setCurrent] = useState<ClientTicket | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await apiGet<{ tickets: ClientTicket[] }>("/api/admin/support");
      setAll(d.tickets);
      setError("");
    } catch {
      setError(t("supportLoadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function open(id: string) {
    try {
      const d = await apiGet<{ ticket: ClientTicket }>(`/api/support/${id}`);
      setCurrent(d.ticket);
    } catch {
      toast.error(ts("notFound"));
    }
  }

  const rows = filter ? all.filter((tk) => tk.status === filter) : all;
  const count = (s: string) => all.filter((tk) => tk.status === s).length;

  return (
    <AdminShell title={t("supportTitle")} subtitle={t("supportSub")}>
      {error ? <p className="mb-4 text-sm text-[var(--sale)]">{error}</p> : null}
      {current ? (
        <div className="grid gap-4">
          <button type="button" className="w-fit text-sm font-semibold text-[var(--teal)] hover:underline" onClick={() => setCurrent(null)}>
            ← {ts("back")}
          </button>
          <h2 className="font-display text-xl font-semibold">{current.subject}</h2>
          <TicketThread
            ticket={current}
            staff
            onChange={(next) => {
              setCurrent(next);
              void load();
            }}
          />
        </div>
      ) : (
        <>
          <FilterTabs<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: "open", label: ts("status.open"), count: count("open") },
              { value: "answered", label: ts("status.answered"), count: count("answered") },
              { value: "closed", label: ts("status.closed") },
              { value: "", label: t("filterAll") },
            ]}
          />
          {rows.length === 0 ? (
            <EmptyState>{t("supportEmpty")}</EmptyState>
          ) : (
            <ul className="grid gap-2">
              {rows.map((tk) => (
                <li key={tk.id}>
                  <button
                    type="button"
                    onClick={() => void open(tk.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 px-4 py-3 text-left text-sm hover:border-[var(--teal)]"
                  >
                    <span className="grid gap-0.5">
                      <span className="font-semibold">{tk.subject}</span>
                      <span className="text-xs text-[var(--muted)]">
                        {tk.id} · {ts(`category.${tk.category}`)}
                        {tk.order ? ` · ${tk.order}` : ""}
                        {tk.customer ? ` · ${tk.customer.name}` : ""} · {tk.updatedAt.slice(0, 10)} ·{" "}
                        {t("messagesCount", { n: tk.messageCount })}
                      </span>
                    </span>
                    <StatusPill status={tk.status} label={ts(`status.${tk.status}`)} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </AdminShell>
  );
}
