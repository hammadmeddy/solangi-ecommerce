"use client";

import { FormEvent, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { apiGet, apiSend } from "@/lib/api-client";
import { useToast } from "@/components/ui/Toaster";
import { inputClass } from "./AdminBits";

type Row = { id: string; name: string; commissionPct: number | null; products: number };
type Data = { defaultCommissionPct: number; categories: Row[] };

/** Commission % per category; blank uses the site default. */
export function AdminCategoryCommission() {
  const t = useTranslations("Admin");
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  function apply(d: Data) {
    setData(d);
    setValues(Object.fromEntries(d.categories.map((c) => [c.id, c.commissionPct == null ? "" : String(c.commissionPct)])));
  }

  useEffect(() => {
    apiGet<Data>("/api/admin/categories").then(apply).catch(() => undefined);
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!data) return;
    setBusy(true);
    try {
      const rates = data.categories.map((c) => {
        const v = (values[c.id] ?? "").trim();
        return { id: c.id, commissionPct: v === "" ? null : Math.max(0, Math.min(90, Math.round(Number(v) || 0))) };
      });
      apply(await apiSend<Data>("PATCH", "/api/admin/categories", { rates }));
      toast.success(t("saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (!data) return null;
  return (
    <form className="mt-10 grid gap-3 border-t border-[var(--line)] pt-6" onSubmit={save}>
      <h2 className="text-sm font-semibold">{t("categoryCommissionTitle")}</h2>
      <p className="text-sm text-[var(--muted)]">
        {t("categoryCommissionBody", { pct: data.defaultCommissionPct })}
      </p>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {data.categories.map((c) => (
          <label key={c.id} className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-1.5 text-sm">
            <span>
              {c.name}
              <span className="block text-xs text-[var(--muted)]">{t("categoryProducts", { n: c.products })}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={90}
                value={values[c.id] ?? ""}
                placeholder={String(data.defaultCommissionPct)}
                onChange={(e) => setValues({ ...values, [c.id]: e.target.value })}
                aria-label={t("categoryCommissionFor", { name: c.name })}
                className={`${inputClass} !w-20 !py-1.5`}
              />
              %
            </span>
          </label>
        ))}
      </div>
      <button
        type="submit"
        disabled={busy}
        className="w-fit rounded-full bg-[var(--ink)] px-5 py-2.5 text-sm font-semibold text-[var(--cream)] disabled:opacity-50"
      >
        {t("save")}
      </button>
    </form>
  );
}
