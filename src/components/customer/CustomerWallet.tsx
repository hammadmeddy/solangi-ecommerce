"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { apiGet, apiPost } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, ghostBtn, inputClass, primaryBtn, StatusPill } from "@/components/admin/AdminBits";
import type { ClientWalletTxn, ClientWithdrawal } from "@/lib/wallet";
import { CustomerShell } from "./CustomerShell";

type WalletData = {
  balancePkr: number;
  minWithdrawalPkr: number;
  transactions: ClientWalletTxn[];
  withdrawals: ClientWithdrawal[];
};

const METHODS = ["jazzcash", "easypaisa", "bank"] as const;

export function CustomerWallet() {
  const t = useTranslations("Wallet");
  const tc = useTranslations("Customer");
  const { format } = useCurrency();
  const toast = useToast();
  const [data, setData] = useState<WalletData | null>(null);
  const [error, setError] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    amount: "",
    method: "jazzcash" as (typeof METHODS)[number],
    accountTitle: "",
    accountNumber: "",
    bankName: "",
  });

  const load = useCallback(async () => {
    try {
      setData(await apiGet<WalletData>("/api/wallet"));
    } catch {
      setError(tc("loadFailed"));
    }
  }, [tc]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasOpen = data?.withdrawals.some((w) => w.status === "requested") ?? false;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      await apiPost("/api/wallet/withdrawals", {
        amountPkr: Math.floor(Number(form.amount)),
        method: form.method,
        accountTitle: form.accountTitle.trim(),
        accountNumber: form.accountNumber.trim(),
        ...(form.method === "bank" ? { bankName: form.bankName.trim() } : {}),
      });
      toast.success(t("withdrawRequested"), t("withdrawRequestedDetail"));
      setWithdrawing(false);
      setForm({ ...form, amount: "" });
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CustomerShell title={t("title")} subtitle={t("sub")}>
      {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
      {!data ? (
        error ? null : <PremiumLoader variant="panel" label={tc("loading")} />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <section className="flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-[var(--ink)] p-5 text-[var(--cream)]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">{t("balance")}</p>
              <p className="font-display text-4xl font-semibold">{format(data.balancePkr)}</p>
              <p className="mt-1 text-xs opacity-80">{t("balanceHint")}</p>
            </div>
            {!withdrawing ? (
              <button
                type="button"
                disabled={hasOpen || data.balancePkr < data.minWithdrawalPkr}
                onClick={() => {
                  setForm({ ...form, amount: String(data.balancePkr) });
                  setWithdrawing(true);
                }}
                className="rounded-full bg-[var(--cream)] px-5 py-2.5 text-sm font-semibold text-[var(--ink)] disabled:opacity-50"
              >
                {t("withdraw")}
              </button>
            ) : null}
          </section>
          {hasOpen ? (
            <p className="-mt-3 text-xs text-[var(--muted)]">{t("withdrawOpen")}</p>
          ) : data.balancePkr < data.minWithdrawalPkr ? (
            <p className="-mt-3 text-xs text-[var(--muted)]">
              {t("withdrawMin", { amount: format(data.minWithdrawalPkr) })}
            </p>
          ) : null}

          <section className="grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--mist)]/40 p-4 text-sm sm:grid-cols-2">
            <div>
              <h2 className="font-display text-base font-semibold">{t("howInTitle")}</h2>
              <ul className="mt-1.5 grid list-disc gap-1 ps-5">
                <li>{t("howIn1")}</li>
                <li>{t("howIn2")}</li>
                <li>{t("howIn3")}</li>
              </ul>
            </div>
            <div>
              <h2 className="font-display text-base font-semibold">{t("howOutTitle")}</h2>
              <ul className="mt-1.5 grid list-disc gap-1 ps-5">
                <li>{t("howOut1")}</li>
                <li>{t("howOut2", { amount: format(data.minWithdrawalPkr) })}</li>
              </ul>
            </div>
            <p className="text-xs text-[var(--muted)] sm:col-span-2">{t("noTopUp")}</p>
          </section>


          {withdrawing ? (
            <form onSubmit={submit} className="grid gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-4">
              <h2 className="font-display text-lg font-semibold">{t("withdrawTitle")}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-medium">
                  {t("amount")}
                  <input
                    type="number"
                    required
                    min={data.minWithdrawalPkr}
                    max={data.balancePkr}
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  {t("method")}
                  <select
                    value={form.method}
                    onChange={(e) => setForm({ ...form, method: e.target.value as typeof form.method })}
                    className={inputClass}
                  >
                    {METHODS.map((m) => (
                      <option key={m} value={m}>
                        {t(`methods.${m}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  {t("accountTitle")}
                  <input
                    required
                    minLength={3}
                    value={form.accountTitle}
                    onChange={(e) => setForm({ ...form, accountTitle: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  {form.method === "bank" ? t("ibanLabel") : t("mobileAccountLabel")}
                  <input
                    required
                    inputMode={form.method === "bank" ? "text" : "numeric"}
                    placeholder={form.method === "bank" ? "PK36SCBL0000001123456702" : "03xxxxxxxxx"}
                    value={form.accountNumber}
                    onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                    className={inputClass}
                  />
                </label>
                {form.method === "bank" ? (
                  <label className="grid gap-1 text-xs font-medium">
                    {t("bankName")}
                    <input
                      required
                      value={form.bankName}
                      onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                ) : null}
              </div>
              <p className="text-xs text-[var(--muted)]">{t("withdrawNote")}</p>
              {formError ? <p className="text-sm text-[var(--sale)]">{formError}</p> : null}
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className={primaryBtn}>
                  {t("withdrawSubmit")}
                </button>
                <button type="button" className={ghostBtn} onClick={() => setWithdrawing(false)}>
                  {tc("cancelAction")}
                </button>
              </div>
            </form>
          ) : null}

          {data.withdrawals.length ? (
            <section>
              <h2 className="mb-2 font-display text-lg font-semibold">{t("withdrawalsTitle")}</h2>
              <ul className="grid gap-2">
                {data.withdrawals.map((w) => (
                  <li key={w.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {format(w.amountPkr)} · {t(`methods.${w.method}`)} · {w.accountNumber}
                      </span>
                      <StatusPill status={w.status === "requested" ? "pending" : w.status} label={t(`wStatus.${w.status}`)} />
                    </div>
                    <p className="text-xs text-[var(--muted)]">
                      {w.id} · {w.createdAt.slice(0, 10)}
                      {w.paidRef ? ` · ${t("reference")}: ${w.paidRef}` : ""}
                    </p>
                    {w.adminNote ? <p className="mt-1 text-xs">{w.adminNote}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section>
            <h2 className="mb-2 font-display text-lg font-semibold">{t("historyTitle")}</h2>
            {data.transactions.length === 0 ? (
              <EmptyState>{t("historyEmpty")}</EmptyState>
            ) : (
              <ul className="grid gap-1 rounded-xl border border-[var(--line)] bg-white/70 p-2 text-sm">
                {data.transactions.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-2 py-2 last:border-0">
                    <span className="grid">
                      <span className="font-medium">
                        {t(`kind.${x.kind}`)}
                        {x.refId ? <span className="text-[var(--muted)]"> · {x.refId}</span> : null}
                      </span>
                      {x.note && x.kind.startsWith("admin") ? (
                        <span className="text-xs text-[var(--muted)]">{x.note}</span>
                      ) : null}
                      <span className="text-xs text-[var(--muted)]">{new Date(x.createdAt).toLocaleString()}</span>
                    </span>
                    <span className="text-right">
                      <span className={`block font-semibold ${x.amountPkr > 0 ? "text-[var(--teal)]" : "text-[var(--sale)]"}`}>
                        {x.amountPkr > 0 ? "+" : "−"}
                        {format(Math.abs(x.amountPkr))}
                      </span>
                      <span className="text-xs text-[var(--muted)]">
                        {t("balanceAfter")} {format(x.balanceAfter)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <p className="text-xs text-[var(--muted)]">{t("how")}</p>
        </div>
      )}
    </CustomerShell>
  );
}
