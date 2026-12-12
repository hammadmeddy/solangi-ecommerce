"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { AdminShell } from "./AdminShell";
import { dangerBtn, EmptyState, FilterTabs, ghostBtn, inputClass, primaryBtn, StatCard, StatusPill } from "./AdminBits";
import { apiGet, apiSend } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import type { ClientWalletTxn, ClientWithdrawal } from "@/lib/wallet";

type Tab = "withdrawals" | "balances";
type WStatus = "requested" | "paid" | "rejected" | "";
type Holder = { id: string; name: string; phone: string; email: string | null; role: string; status: string; walletBalancePkr: number };
type Summary = { users: Holder[]; totalBalancePkr: number; pendingWithdrawals: number; pendingWithdrawalPkr: number };

export function AdminWallets() {
  const t = useTranslations("Admin");
  const tw = useTranslations("Wallet");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [tab, setTab] = useState<Tab>("withdrawals");
  const [wFilter, setWFilter] = useState<WStatus>("requested");
  const [withdrawals, setWithdrawals] = useState<ClientWithdrawal[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Holder | null>(null);
  const [history, setHistory] = useState<ClientWalletTxn[]>([]);
  const [adjust, setAdjust] = useState({ direction: "credit" as "credit" | "debit", amount: "", note: "" });
  const [error, setError] = useState("");

  const loadWithdrawals = useCallback(async () => {
    try {
      const d = await apiGet<{ withdrawals: ClientWithdrawal[] }>("/api/admin/withdrawals");
      setWithdrawals(d.withdrawals);
    } catch {
      setError(t("walletsLoadFailed"));
    }
  }, [t]);

  const loadSummary = useCallback(async (search: string) => {
    try {
      setSummary(await apiGet<Summary>(`/api/admin/wallets${search ? `?q=${encodeURIComponent(search)}` : ""}`));
    } catch {
      setError(t("walletsLoadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void loadWithdrawals();
    void loadSummary("");
  }, [loadWithdrawals, loadSummary]);

  async function openHolder(h: Holder) {
    setSelected(h);
    setAdjust({ direction: "credit", amount: "", note: "" });
    try {
      const d = await apiGet<{ user: Holder; transactions: ClientWalletTxn[] }>(`/api/admin/wallets/${h.id}`);
      setSelected({ ...h, walletBalancePkr: d.user.walletBalancePkr });
      setHistory(d.transactions);
    } catch {
      setHistory([]);
    }
  }

  async function decide(w: ClientWithdrawal, action: "paid" | "rejected") {
    let body: Record<string, string>;
    if (action === "paid") {
      const ref = await dialog.prompt({ message: t("withdrawalPaidPrompt", { amount: format(w.amountPkr), account: w.accountNumber }), minLength: 1, multiline: false });
      if (!ref) return;
      body = { action, paidRef: ref };
    } else {
      const note = await dialog.prompt({ message: t("withdrawalRejectPrompt"), tone: "danger", minLength: 1 });
      if (!note) return;
      body = { action, note };
    }
    setBusyId(w.id);
    try {
      await apiSend("PATCH", `/api/admin/withdrawals/${w.id}`, body);
      toast.success(t("withdrawalSaved"), t("customerNotified"));
      await Promise.all([loadWithdrawals(), loadSummary(q)]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("withdrawalSaveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  async function submitAdjust(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const amount = Math.floor(Number(adjust.amount));
    if (!amount || amount <= 0) return;
    try {
      await apiSend("POST", `/api/admin/wallets/${selected.id}`, {
        amountPkr: adjust.direction === "credit" ? amount : -amount,
        note: adjust.note.trim(),
      });
      toast.success(t("walletAdjusted"));
      await Promise.all([openHolder(selected), loadSummary(q)]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("walletAdjustFailed"));
    }
  }

  const rows = wFilter ? withdrawals.filter((w) => w.status === wFilter) : withdrawals;

  return (
    <AdminShell title={t("walletsTitle")} subtitle={t("walletsSub")}>
      {error ? <p className="mb-4 text-sm text-[var(--sale)]">{error}</p> : null}
      {summary ? (
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3">
          <StatCard label={t("walletTotal")} value={format(summary.totalBalancePkr)} hint={t("walletTotalHint")} />
          <StatCard
            label={t("walletPending")}
            value={format(summary.pendingWithdrawalPkr)}
            hint={t("walletPendingHint", { n: summary.pendingWithdrawals })}
          />
        </div>
      ) : null}

      <FilterTabs<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "withdrawals", label: t("tabWithdrawals"), count: withdrawals.filter((w) => w.status === "requested").length },
          { value: "balances", label: t("tabBalances") },
        ]}
      />

      {tab === "withdrawals" ? (
        <>
          <FilterTabs<WStatus>
            value={wFilter}
            onChange={setWFilter}
            options={[
              { value: "requested", label: tw("wStatus.requested") },
              { value: "paid", label: tw("wStatus.paid") },
              { value: "rejected", label: tw("wStatus.rejected") },
              { value: "", label: t("filterAll") },
            ]}
          />
          {rows.length === 0 ? (
            <EmptyState>{t("withdrawalsEmpty")}</EmptyState>
          ) : (
            <div className="grid gap-3">
              {rows.map((w) => (
                <article key={w.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 p-4 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {format(w.amountPkr)} · {tw(`methods.${w.method}`)}
                        <StatusPill status={w.status === "requested" ? "pending" : w.status} label={tw(`wStatus.${w.status}`)} />
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        {w.id} · {w.createdAt.slice(0, 10)}
                        {w.customer ? ` · ${w.customer.name} · ${w.customer.phone}` : ""}
                      </p>
                    </div>
                  </div>
                  <dl className="mt-2 grid gap-0.5 rounded-lg bg-white/80 px-3 py-2 text-xs sm:grid-cols-[auto_1fr] sm:gap-x-3">
                    <dt className="text-[var(--muted)]">{tw("accountTitle")}</dt>
                    <dd className="font-medium">{w.accountTitle}</dd>
                    <dt className="text-[var(--muted)]">{w.method === "bank" ? tw("ibanLabel") : tw("mobileAccountLabel")}</dt>
                    <dd className="font-mono font-medium">{w.accountNumber}</dd>
                    {w.bankName ? (
                      <>
                        <dt className="text-[var(--muted)]">{tw("bankName")}</dt>
                        <dd className="font-medium">{w.bankName}</dd>
                      </>
                    ) : null}
                    {w.paidRef ? (
                      <>
                        <dt className="text-[var(--muted)]">{tw("reference")}</dt>
                        <dd className="font-medium">{w.paidRef}</dd>
                      </>
                    ) : null}
                  </dl>
                  {w.adminNote ? <p className="mt-2 text-xs">{w.adminNote}</p> : null}
                  {w.status === "requested" ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" disabled={busyId === w.id} className={primaryBtn} onClick={() => void decide(w, "paid")}>
                        {t("markPaid")}
                      </button>
                      <button type="button" disabled={busyId === w.id} className={dangerBtn} onClick={() => void decide(w, "rejected")}>
                        {t("reject")}
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
          <p className="mt-4 text-xs text-[var(--muted)]">{t("withdrawalsHow")}</p>
        </>
      ) : selected ? (
        <div className="grid gap-4">
          <button type="button" className="w-fit text-sm font-semibold text-[var(--teal)] hover:underline" onClick={() => setSelected(null)}>
            ← {t("walletBack")}
          </button>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-semibold">
              {selected.name} <span className="text-sm font-normal text-[var(--muted)]">{selected.phone}</span>
            </h2>
            <p className="font-display text-2xl font-semibold">{format(selected.walletBalancePkr)}</p>
          </div>
          <form onSubmit={submitAdjust} className="grid gap-2 rounded-xl border border-[var(--line)] bg-white/80 p-3 sm:grid-cols-[auto_8rem_1fr_auto] sm:items-end">
            <label className="grid gap-1 text-xs font-medium">
              {t("adjustType")}
              <select
                value={adjust.direction}
                onChange={(e) => setAdjust({ ...adjust, direction: e.target.value as "credit" | "debit" })}
                className={inputClass}
              >
                <option value="credit">{t("adjustCredit")}</option>
                <option value="debit">{t("adjustDebit")}</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-medium">
              {t("adjustAmount")}
              <input
                type="number"
                min={1}
                required
                value={adjust.amount}
                onChange={(e) => setAdjust({ ...adjust, amount: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="grid gap-1 text-xs font-medium">
              {t("adjustReason")}
              <input
                required
                minLength={3}
                value={adjust.note}
                onChange={(e) => setAdjust({ ...adjust, note: e.target.value })}
                placeholder={t("adjustReasonHint")}
                className={inputClass}
              />
            </label>
            <button type="submit" className={primaryBtn}>
              {t("save")}
            </button>
          </form>
          {history.length === 0 ? (
            <EmptyState>{tw("historyEmpty")}</EmptyState>
          ) : (
            <ul className="grid gap-1 rounded-xl border border-[var(--line)] bg-white/70 p-2 text-sm">
              {history.map((x) => (
                <li key={x.id} className="flex flex-wrap justify-between gap-2 border-b border-[var(--line)] px-2 py-1.5 last:border-0">
                  <span>
                    {tw(`kind.${x.kind}`)}
                    {x.refId ? <span className="text-[var(--muted)]"> · {x.refId}</span> : null}
                    {x.note ? <span className="block text-xs text-[var(--muted)]">{x.note}</span> : null}
                    <span className="block text-xs text-[var(--muted)]">{new Date(x.createdAt).toLocaleString()}</span>
                  </span>
                  <span className={`font-semibold ${x.amountPkr > 0 ? "text-[var(--teal)]" : "text-[var(--sale)]"}`}>
                    {x.amountPkr > 0 ? "+" : "−"}
                    {format(Math.abs(x.amountPkr))}
                    <span className="block text-right text-xs font-normal text-[var(--muted)]">{format(x.balanceAfter)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <>
          <form
            className="mb-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void loadSummary(q.trim());
            }}
          >
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("walletSearch")}
              aria-label={t("walletSearch")}
              className={`${inputClass} flex-1`}
            />
            <button type="submit" className={ghostBtn}>
              {t("search")}
            </button>
          </form>
          {!summary || summary.users.length === 0 ? (
            <EmptyState>{q ? t("walletNoMatch") : t("walletNoHolders")}</EmptyState>
          ) : (
            <ul className="grid gap-2">
              {summary.users.map((u) => (
                <li key={u.id}>
                  <button
                    type="button"
                    onClick={() => void openHolder(u)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 px-4 py-3 text-left text-sm hover:border-[var(--teal)]"
                  >
                    <span>
                      <span className="font-semibold">{u.name}</span>
                      <span className="block text-xs text-[var(--muted)]">
                        {u.phone}
                        {u.email ? ` · ${u.email}` : ""}
                      </span>
                    </span>
                    <span className="font-semibold">{format(u.walletBalancePkr)}</span>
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
