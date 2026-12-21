"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { AdminShell } from "./AdminShell";
import { dangerBtn, EmptyState, ghostBtn, inputClass, primaryBtn, StatusPill } from "./AdminBits";
import { apiGet, apiSend } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import type { ClientCoupon } from "@/lib/coupon-admin";

type Form = {
  id?: string;
  code: string;
  kind: "percent" | "fixed";
  value: string;
  minOrderPkr: string;
  maxDiscountPkr: string;
  startsAt: string;
  expiresAt: string;
  usageLimit: string;
  perUserLimit: string;
  description: string;
  active: boolean;
  showToCustomers: boolean;
};

const EMPTY: Form = {
  code: "",
  kind: "percent",
  value: "10",
  minOrderPkr: "0",
  maxDiscountPkr: "",
  startsAt: "",
  expiresAt: "",
  usageLimit: "",
  perUserLimit: "1",
  description: "",
  active: true,
  showToCustomers: true,
};

/** Dates are picked as Pakistan calendar days. */
function pkDay(iso: string | null) {
  return iso ? new Date(new Date(iso).getTime() + 5 * 3_600_000).toISOString().slice(0, 10) : "";
}

function toForm(c: ClientCoupon): Form {
  return {
    id: c.id,
    code: c.code,
    kind: c.kind as Form["kind"],
    value: String(c.value),
    minOrderPkr: String(c.minOrderPkr),
    maxDiscountPkr: c.maxDiscountPkr == null ? "" : String(c.maxDiscountPkr),
    startsAt: pkDay(c.startsAt),
    expiresAt: pkDay(c.expiresAt),
    usageLimit: c.usageLimit == null ? "" : String(c.usageLimit),
    perUserLimit: String(c.perUserLimit),
    description: c.description,
    active: c.active,
    showToCustomers: c.showToCustomers,
  };
}

function statusOf(c: ClientCoupon) {
  if (!c.active) return "inactive";
  if (c.expiresAt && new Date(c.expiresAt) <= new Date()) return "expired";
  if (c.usageLimit != null && c.usedCount >= c.usageLimit) return "expired";
  return "active";
}

export function AdminCoupons() {
  const t = useTranslations("Admin");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [coupons, setCoupons] = useState<ClientCoupon[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await apiGet<{ coupons: ClientCoupon[] }>("/api/admin/coupons");
      setCoupons(d.coupons);
    } catch {
      setError(t("couponsLoadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setError("");
    const body = {
      code: form.code,
      kind: form.kind,
      value: Number(form.value),
      minOrderPkr: Number(form.minOrderPkr || 0),
      maxDiscountPkr: form.kind === "percent" ? num(form.maxDiscountPkr) : null,
      startsAt: form.startsAt ? `${form.startsAt}T00:00:00+05:00` : null,
      expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59+05:00` : null,
      usageLimit: num(form.usageLimit),
      perUserLimit: Number(form.perUserLimit || 1),
      description: form.description,
      active: form.active,
      showToCustomers: form.showToCustomers,
    };
    try {
      if (form.id) await apiSend("PATCH", `/api/admin/coupons/${form.id}`, body);
      else await apiSend("POST", "/api/admin/coupons", body);
      toast.success(t("couponSaved"));
      setForm(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("couponSaveFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(c: ClientCoupon) {
    try {
      await apiSend("PATCH", `/api/admin/coupons/${c.id}`, { active: !c.active });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("couponSaveFailed"));
    }
  }

  async function remove(c: ClientCoupon) {
    if (!(await dialog.confirm({ message: t("couponDeleteConfirm", { code: c.code }), tone: "danger" }))) return;
    await apiSend("DELETE", `/api/admin/coupons/${c.id}`).catch(() => undefined);
    await load();
  }

  const field = (key: keyof Form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    form ? (
      <label className="grid gap-1 text-xs font-medium">
        {label}
        <input
          value={String(form[key] ?? "")}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
          className={inputClass}
          {...props}
        />
      </label>
    ) : null;

  return (
    <AdminShell title={t("couponsTitle")} subtitle={t("couponsSub")}>
      {form ? (
        <form onSubmit={save} className="mb-6 grid gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-4">
          <h2 className="font-display text-lg font-semibold">{form.id ? t("couponEdit") : t("couponNew")}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {field("code", t("couponCode"), { required: true, placeholder: "EID10", style: { textTransform: "uppercase" } })}
            <label className="grid gap-1 text-xs font-medium">
              {t("couponKind")}
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as Form["kind"] })}
                className={inputClass}
              >
                <option value="percent">{t("couponPercent")}</option>
                <option value="fixed">{t("couponFixed")}</option>
              </select>
            </label>
            {field("value", form.kind === "percent" ? t("couponValuePct") : t("couponValuePkr"), {
              type: "number",
              min: 1,
              max: form.kind === "percent" ? 90 : undefined,
              required: true,
            })}
            {field("minOrderPkr", t("couponMinOrder"), { type: "number", min: 0 })}
            {form.kind === "percent"
              ? field("maxDiscountPkr", t("couponMaxDiscount"), { type: "number", min: 1, placeholder: t("noLimit") })
              : null}
            {field("usageLimit", t("couponUsageLimit"), { type: "number", min: 1, placeholder: t("noLimit") })}
            {field("perUserLimit", t("couponPerUser"), { type: "number", min: 1, required: true })}
            {field("startsAt", t("couponStarts"), { type: "date" })}
            {field("expiresAt", t("couponExpires"), { type: "date" })}
          </div>
          {field("description", t("couponDescription"), { maxLength: 160, placeholder: t("couponDescriptionHint") })}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="h-4 w-4 accent-[var(--teal)]"
            />
            {t("couponActive")}
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.showToCustomers}
              onChange={(e) => setForm({ ...form, showToCustomers: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-[var(--teal)]"
            />
            <span>
              {t("couponShow")}
              <span className="block text-xs text-[var(--muted)]">{t("couponShowHint")}</span>
            </span>
          </label>
          {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={primaryBtn}>
              {t("save")}
            </button>
            <button type="button" className={ghostBtn} onClick={() => setForm(null)}>
              {t("cancel")}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className={`${primaryBtn} mb-5`} onClick={() => setForm({ ...EMPTY })}>
          {t("couponNew")}
        </button>
      )}

      {coupons.length === 0 ? (
        <EmptyState>{t("couponsEmpty")}</EmptyState>
      ) : (
        <div className="grid gap-3">
          {coupons.map((c) => {
            const status = statusOf(c);
            return (
              <article key={c.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 p-4 text-sm">
                <div className="grid gap-0.5">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <code className="rounded bg-[var(--mist)] px-1.5 py-0.5">{c.code}</code>
                    {c.kind === "percent" ? `${c.value}%` : format(c.value)} {t("off")}
                    <StatusPill status={status} label={t(`couponStatus_${status}`)} />
                    {c.showToCustomers ? (
                      <span className="rounded-full bg-[var(--mist)] px-2 py-0.5 text-[0.7rem] font-semibold text-[var(--teal)]">
                        {t("couponShown")}
                      </span>
                    ) : null}
                  </p>
                  {c.description ? <p className="text-xs">{c.description}</p> : null}
                  <p className="text-xs text-[var(--muted)]">
                    {t("couponUsed", { used: c.usedCount, limit: c.usageLimit ?? "∞" })}
                    {c.minOrderPkr ? ` · ${t("couponMinShort", { amount: format(c.minOrderPkr) })}` : ""}
                    {c.maxDiscountPkr ? ` · ${t("couponCapShort", { amount: format(c.maxDiscountPkr) })}` : ""}
                    {c.expiresAt ? ` · ${t("couponUntil", { date: pkDay(c.expiresAt) })}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={ghostBtn} onClick={() => setForm(toForm(c))}>
                    {t("edit")}
                  </button>
                  <button type="button" className={ghostBtn} onClick={() => void toggle(c)}>
                    {c.active ? t("deactivate") : t("activate")}
                  </button>
                  <button type="button" className={dangerBtn} onClick={() => void remove(c)}>
                    {t("delete")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
