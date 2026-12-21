"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/Toaster";
import { apiGet, apiSend } from "@/lib/api-client";
import { AdminShell } from "./AdminShell";
import { EmptyState, ghostBtn, StatCard } from "./AdminBits";

type Sub = { id: string; email: string; locale: string; createdAt: string; unsubscribedAt: string | null };

export function AdminNewsletter() {
  const t = useTranslations("Admin");
  const toast = useToast();
  const [rows, setRows] = useState<Sub[] | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      setRows((await apiGet<{ subscribers: Sub[] }>("/api/admin/newsletter")).subscribers);
    } catch {
      toast.error(t("newsletterLoadFailed"));
      setRows([]);
    }
  }, [t, toast]);
  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(
    () => (rows ?? []).filter((r) => !q.trim() || r.email.includes(q.trim().toLowerCase())),
    [rows, q],
  );
  const active = (rows ?? []).filter((r) => !r.unsubscribedAt).length;

  async function toggle(r: Sub) {
    try {
      await apiSend("PATCH", "/api/admin/newsletter", { id: r.id, subscribed: Boolean(r.unsubscribedAt) });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("newsletterFailed"));
    }
  }

  return (
    <AdminShell title={t("newsletterTitle")} subtitle={t("newsletterSub")}>
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label={t("newsletterActive")} value={String(active)} />
        <StatCard label={t("newsletterRemoved")} value={String((rows?.length ?? 0) - active)} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm"
          placeholder={t("newsletterSearch")}
          aria-label={t("newsletterSearch")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <a href="/api/admin/newsletter?format=csv" className={ghostBtn} download>
          {t("newsletterCsv")}
        </a>
      </div>
      <p className="mb-4 max-w-2xl text-sm text-[var(--muted)]">{t("newsletterHint")}</p>
      {rows === null ? null : shown.length === 0 ? (
        <EmptyState>{t("newsletterEmpty")}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-white/80">
          <table className="w-full text-sm">
            <thead className="text-start text-xs uppercase tracking-wider text-[var(--muted)]">
              <tr>
                <th className="px-3 py-2 text-start">{t("newsletterEmail")}</th>
                <th className="px-3 py-2 text-start">{t("newsletterLang")}</th>
                <th className="px-3 py-2 text-start">{t("newsletterSince")}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={`border-t border-[var(--line)] ${r.unsubscribedAt ? "text-[var(--muted)] line-through" : ""}`}>
                  <td className="px-3 py-2" dir="ltr">
                    {r.email}
                  </td>
                  <td className="px-3 py-2 uppercase">{r.locale}</td>
                  <td className="px-3 py-2">{new Date(r.createdAt).toLocaleDateString()}</td>
                  <td className="px-3 py-2 text-end">
                    <button type="button" className={ghostBtn} onClick={() => void toggle(r)}>
                      {r.unsubscribedAt ? t("newsletterRestore") : t("newsletterRemove")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminShell>
  );
}
