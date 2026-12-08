"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { apiGet, apiPost } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, FilterTabs, ghostBtn, inputClass, primaryBtn, StatCard, StatusPill } from "@/components/admin/AdminBits";
import type { ClientCoinTxn } from "@/lib/coins";
import type { ClientCoinWithdrawal } from "@/lib/coin-withdrawals";
import { CustomerShell } from "./CustomerShell";

type Rank = {
  level: number;
  name: string;
  nameUr: string;
  coinsRequired: number;
  rewardPkr: number;
  giftReward: string;
  perks: string;
};
type Reward = {
  id: string;
  level: number;
  rankName: string;
  amountPkr: number;
  gift: string;
  status: string;
  adminNote: string;
  createdAt: string;
};
type OrderCoins = {
  id: string;
  placedAt: string;
  status: string;
  totalPkr: number;
  coinsEarned: number;
  coinsRedeemed: number;
  coinDiscountPkr: number;
};
type Data = {
  coinBalance: number;
  coinsEarnedTotal: number;
  redeemedShopping: number;
  cashedOut: number;
  redeemedTotal: number;
  balanceValuePkr: number;
  rankLevel: number;
  ranks: Rank[];
  nextRank: { level: number; coinsRequired: number } | null;
  settings: {
    coinSharePct: number;
    coinValuePkr: number;
    coinMaxRedeemPct: number;
    referrerCoins: number;
    refereeCoins: number;
    minCoinWithdrawal: number;
  };
  referral: { code: string; joined: number; rewarded: number };
  transactions: ClientCoinTxn[];
  orders: OrderCoins[];
  withdrawals: ClientCoinWithdrawal[];
  rewards: Reward[];
};
type Tab = "all" | "earned" | "redeemed" | "orders" | "cashouts" | "rewards";

const EARN_KINDS = ["earned", "referral", "admin_credit"];
const REDEEM_KINDS = ["redeemed", "withdrawal"];
const METHODS = ["jazzcash", "easypaisa", "bank"] as const;

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
}

export function CustomerRewards() {
  const t = useTranslations("Rewards");
  const tc = useTranslations("Customer");
  const tw = useTranslations("Wallet");
  const locale = useLocale();
  const { format } = useCurrency();
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [cashingOut, setCashingOut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    coins: "",
    method: "jazzcash" as (typeof METHODS)[number],
    accountTitle: "",
    accountNumber: "",
    bankName: "",
  });

  const load = useCallback(async () => {
    try {
      setData(await apiGet<Data>("/api/rewards"));
    } catch {
      setError(tc("loadFailed"));
    }
  }, [tc]);

  useEffect(() => {
    setOrigin(window.location.origin);
    void load();
  }, [load]);

  const rankName = (r?: Rank) => (r ? (locale === "ur" && r.nameUr ? r.nameUr : r.name) : t("noRank"));
  const current = data?.ranks.find((r) => r.level === data.rankLevel);
  const nextRankFull = data?.nextRank ? data.ranks.find((r) => r.level === data.nextRank!.level) : undefined;
  const prevTarget = current?.coinsRequired ?? 0;
  const remaining = data?.nextRank ? Math.max(0, data.nextRank.coinsRequired - data.coinsEarnedTotal) : 0;
  const progress =
    data?.nextRank != null
      ? Math.min(100, Math.max(0, ((data.coinsEarnedTotal - prevTarget) / (data.nextRank.coinsRequired - prevTarget)) * 100))
      : 100;
  const link = data ? `${origin}/${locale}/auth/register?ref=${data.referral.code}` : "";
  const openCashOut = data?.withdrawals.some((w) => w.status === "pending" || w.status === "approved") ?? false;
  const coinValue = (coins: number) =>
    data ? Math.floor((Math.max(0, coins) * Math.round(data.settings.coinValuePkr * 100)) / 100) : 0;

  const rows = useMemo(() => {
    if (!data) return [];
    if (tab === "earned") return data.transactions.filter((x) => EARN_KINDS.includes(x.kind));
    if (tab === "redeemed") return data.transactions.filter((x) => REDEEM_KINDS.includes(x.kind));
    return data.transactions;
  }, [data, tab]);

  function downloadStatement() {
    if (!data) return;
    const header = [t("colDate"), t("colType"), t("colOrder"), t("colCoins"), t("colBalance"), t("colNote")];
    const lines = data.transactions.map((x) => [
      x.createdAt,
      t(`kind.${x.kind}`),
      x.refId ?? "",
      x.amount,
      x.balanceAfter,
      x.note,
    ]);
    const csv = "﻿" + [header, ...lines].map((r) => r.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "sbi-coins-statement.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  async function submitCashOut(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      await apiPost("/api/rewards/withdrawals", {
        coins: Math.floor(Number(form.coins)),
        method: form.method,
        accountTitle: form.accountTitle.trim(),
        accountNumber: form.accountNumber.trim(),
        ...(form.method === "bank" ? { bankName: form.bankName.trim() } : {}),
      });
      toast.success(t("cashOutRequested"), t("cashOutRequestedDetail"));
      setCashingOut(false);
      setTab("cashouts");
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
        <div className="grid gap-6">
          {/* 1–5: balances and rate */}
          <section className="rounded-2xl bg-[var(--ink)] p-5 text-[var(--cream)]">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">{t("available")}</p>
            <p className="font-display text-4xl font-semibold">🪙 {data.coinBalance.toLocaleString()}</p>
            <p className="mt-1 text-sm opacity-80">{t("coinsWorth", { amount: format(data.balanceValuePkr) })}</p>
            <p className="mt-2 text-xs opacity-70">
              {/* Rupee amounts are shown without decimals, which would turn 0.50 into "Rs 1". */}
              {t("rate", { value: `PKR ${data.settings.coinValuePkr.toFixed(2)}` })}
            </p>
          </section>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <StatCard label={t("lifetimeLabel")} value={data.coinsEarnedTotal.toLocaleString()} hint={t("lifetimeHint")} />
            <StatCard
              label={t("redeemedLabel")}
              value={data.redeemedTotal.toLocaleString()}
              hint={t("redeemedHint", {
                shopping: data.redeemedShopping.toLocaleString(),
                cash: data.cashedOut.toLocaleString(),
              })}
            />
            <StatCard label={t("valueLabel")} value={format(data.balanceValuePkr)} hint={t("valueHint")} />
          </div>

          {/* Rank */}
          <section className="rounded-2xl border border-[var(--line)] bg-white/80 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">{t("yourRank")}</p>
                <p className="font-display text-2xl font-semibold">{rankName(current)}</p>
              </div>
              {data.nextRank ? (
                <p className="text-right text-sm">
                  {t("nextTarget", { rank: rankName(nextRankFull), n: data.nextRank.coinsRequired.toLocaleString() })}
                  <span className="block text-xs text-[var(--muted)]">{t("remaining", { n: remaining.toLocaleString() })}</span>
                </p>
              ) : null}
            </div>
            {data.nextRank ? (
              <div
                className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--mist)]"
                role="progressbar"
                aria-valuenow={Math.round(progress)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="h-full rounded-full bg-[var(--teal)]" style={{ width: `${progress}%` }} />
              </div>
            ) : (
              <p className="mt-2 text-sm text-[var(--teal)]">{t("topRank")}</p>
            )}
            <ol className="mt-4 grid gap-2 sm:grid-cols-5">
              {data.ranks.map((r) => {
                const reached = r.level <= data.rankLevel;
                return (
                  <li
                    key={r.level}
                    className={`rounded-xl border p-3 text-sm ${
                      reached ? "border-[var(--teal)] bg-[var(--teal-soft)]" : "border-[var(--line)] bg-white/70"
                    }`}
                  >
                    <p className="text-xs font-bold text-[var(--muted)]">
                      {reached ? "✓ " : ""}
                      {t("level", { n: r.level })}
                    </p>
                    <p className="font-semibold">{rankName(r)}</p>
                    <p className="text-xs text-[var(--muted)]">{t("needs", { n: r.coinsRequired.toLocaleString() })}</p>
                    {r.rewardPkr ? <p className="mt-1 text-xs font-semibold text-[var(--teal)]">{t("reward", { amount: format(r.rewardPkr) })}</p> : null}
                    {r.giftReward ? <p className="text-xs font-semibold text-[var(--gold)]">🎁 {r.giftReward}</p> : null}
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 text-xs text-[var(--muted)]">
              {t("howEarn", { pct: data.settings.coinSharePct })} {t("rankRule")}
            </p>
          </section>

          {/* 9–10: use coins */}
          <section className="grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-[var(--line)] bg-white/80 p-5">
              <h2 className="font-display text-lg font-semibold">{t("shopTitle")}</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">{t("shopBody", { pct: data.settings.coinMaxRedeemPct })}</p>
              <Link href="/cart" className={`${ghostBtn} mt-3 inline-flex`}>
                {t("shopCta")}
              </Link>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-white/80 p-5">
              <h2 className="font-display text-lg font-semibold">{t("cashTitle")}</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {t("cashBody", {
                  min: data.settings.minCoinWithdrawal.toLocaleString(),
                  amount: format(coinValue(data.settings.minCoinWithdrawal)),
                })}
              </p>
              {openCashOut ? (
                <p className="mt-3 text-xs text-[var(--muted)]">{t("cashOpen")}</p>
              ) : !cashingOut ? (
                <button
                  type="button"
                  disabled={data.coinBalance < data.settings.minCoinWithdrawal}
                  onClick={() => {
                    setForm({ ...form, coins: String(data.coinBalance) });
                    setCashingOut(true);
                  }}
                  className={`${primaryBtn} mt-3`}
                >
                  {t("cashCta")}
                </button>
              ) : null}
            </div>
          </section>

          {cashingOut ? (
            <form onSubmit={submitCashOut} className="grid gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-4">
              <h2 className="font-display text-lg font-semibold">{t("cashTitle")}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-medium">
                  {t("cashCoins")}
                  <input
                    type="number"
                    required
                    min={data.settings.minCoinWithdrawal}
                    max={data.coinBalance}
                    value={form.coins}
                    onChange={(e) => setForm({ ...form, coins: e.target.value })}
                    className={inputClass}
                  />
                  <span className="font-normal text-[var(--muted)]">
                    {t("cashYouGet", { amount: format(coinValue(Number(form.coins) || 0)) })}
                  </span>
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  {tw("method")}
                  <select
                    value={form.method}
                    onChange={(e) => setForm({ ...form, method: e.target.value as typeof form.method })}
                    className={inputClass}
                  >
                    {METHODS.map((m) => (
                      <option key={m} value={m}>
                        {tw(`methods.${m}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  {tw("accountTitle")}
                  <input
                    required
                    minLength={3}
                    value={form.accountTitle}
                    onChange={(e) => setForm({ ...form, accountTitle: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  {form.method === "bank" ? tw("ibanLabel") : tw("mobileAccountLabel")}
                  <input
                    required
                    placeholder={form.method === "bank" ? "PK36SCBL0000001123456702" : "03xxxxxxxxx"}
                    value={form.accountNumber}
                    onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                    className={inputClass}
                  />
                </label>
                {form.method === "bank" ? (
                  <label className="grid gap-1 text-xs font-medium">
                    {tw("bankName")}
                    <input
                      required
                      value={form.bankName}
                      onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                ) : null}
              </div>
              <p className="text-xs text-[var(--muted)]">{t("cashNote")}</p>
              {formError ? <p className="text-sm text-[var(--sale)]">{formError}</p> : null}
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className={primaryBtn}>
                  {t("cashSubmit")}
                </button>
                <button type="button" className={ghostBtn} onClick={() => setCashingOut(false)}>
                  {tc("cancelAction")}
                </button>
              </div>
            </form>
          ) : null}

          {/* 6–8, 11: history */}
          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold">{t("statementTitle")}</h2>
              <button type="button" className={ghostBtn} onClick={downloadStatement} disabled={!data.transactions.length}>
                {t("download")}
              </button>
            </div>
            <FilterTabs<Tab>
              value={tab}
              onChange={setTab}
              options={[
                { value: "all", label: t("tabAll") },
                { value: "earned", label: t("tabEarned") },
                { value: "redeemed", label: t("tabRedeemed") },
                { value: "orders", label: t("tabOrders"), count: data.orders.length },
                { value: "cashouts", label: t("tabCashouts"), count: data.withdrawals.length },
                { value: "rewards", label: t("tabRewards"), count: data.rewards.length },
              ]}
            />

            {tab === "orders" ? (
              data.orders.length === 0 ? (
                <EmptyState>{t("ordersEmpty")}</EmptyState>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead className="text-left text-xs text-[var(--muted)]">
                      <tr>
                        <th className="py-1 font-medium">{t("colOrder")}</th>
                        <th className="py-1 font-medium">{t("colDate")}</th>
                        <th className="py-1 font-medium">{t("colStatus")}</th>
                        <th className="py-1 text-right font-medium">{t("colEarned")}</th>
                        <th className="py-1 text-right font-medium">{t("colRedeemed")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.orders.map((o) => (
                        <tr key={o.id} className="border-t border-[var(--line)]">
                          <td className="py-2 font-medium">{o.id}</td>
                          <td className="py-2">{o.placedAt}</td>
                          <td className="py-2">
                            <StatusPill status={o.status} label={tc(`status.${o.status}`)} />
                          </td>
                          <td className="py-2 text-right text-[var(--teal)]">{o.coinsEarned ? `+${o.coinsEarned.toLocaleString()}` : "—"}</td>
                          <td className="py-2 text-right text-[var(--sale)]">
                            {o.coinsRedeemed ? `−${o.coinsRedeemed.toLocaleString()} (${format(o.coinDiscountPkr)})` : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-xs text-[var(--muted)]">{t("ordersNote")}</p>
                </div>
              )
            ) : tab === "cashouts" ? (
              data.withdrawals.length === 0 ? (
                <EmptyState>{t("cashoutsEmpty")}</EmptyState>
              ) : (
                <ul className="grid gap-2">
                  {data.withdrawals.map((w) => (
                    <li key={w.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 px-4 py-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">
                          🪙 {w.coins.toLocaleString()} → {format(w.valuePkr)} · {tw(`methods.${w.method}`)} · {w.accountNumber}
                        </span>
                        <StatusPill status={w.status} label={t(`cStatus.${w.status}`)} />
                      </div>
                      <p className="text-xs text-[var(--muted)]">
                        {w.id} · {w.createdAt.slice(0, 10)}
                        {w.paidRef ? ` · ${tw("reference")}: ${w.paidRef}` : ""}
                      </p>
                      {w.adminNote ? <p className="mt-1 text-xs">{w.adminNote}</p> : null}
                    </li>
                  ))}
                </ul>
              )
            ) : tab === "rewards" ? (
              data.rewards.length === 0 ? (
                <EmptyState>{t("rewardsEmpty")}</EmptyState>
              ) : (
                <ul className="grid gap-2">
                  {data.rewards.map((g) => (
                    <li key={g.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 px-4 py-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">
                          {data.ranks.some((r) => r.level === g.level)
                            ? rankName(data.ranks.find((r) => r.level === g.level))
                            : g.rankName}
                        </span>
                        <StatusPill status={g.status === "pending" ? "pending" : g.status} label={t(`rStatus.${g.status}`)} />
                      </div>
                      <p className="text-xs text-[var(--muted)]">
                        {g.createdAt.slice(0, 10)}
                        {g.amountPkr ? ` · ${format(g.amountPkr)} ${t("toWalletShort")}` : ""}
                        {g.gift ? ` · 🎁 ${g.gift}` : ""}
                      </p>
                      {g.adminNote ? <p className="mt-1 text-xs">{g.adminNote}</p> : null}
                    </li>
                  ))}
                </ul>
              )
            ) : rows.length === 0 ? (
              <EmptyState>{t("historyEmpty")}</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="text-left text-xs text-[var(--muted)]">
                    <tr>
                      <th className="py-1 font-medium">{t("colDate")}</th>
                      <th className="py-1 font-medium">{t("colType")}</th>
                      <th className="py-1 font-medium">{t("colOrder")}</th>
                      <th className="py-1 text-right font-medium">{t("colCoins")}</th>
                      <th className="py-1 text-right font-medium">{t("colBalance")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((x) => (
                      <tr key={x.id} className="border-t border-[var(--line)] align-top">
                        <td className="py-2 text-xs">{new Date(x.createdAt).toLocaleString()}</td>
                        <td className="py-2">
                          {t(`kind.${x.kind}`)}
                          {x.note && x.kind.startsWith("admin") ? <span className="block text-xs text-[var(--muted)]">{x.note}</span> : null}
                        </td>
                        <td className="py-2 text-xs">{x.refId ?? "—"}</td>
                        <td className={`py-2 text-right font-semibold ${x.amount > 0 ? "text-[var(--teal)]" : "text-[var(--sale)]"}`}>
                          {x.amount > 0 ? "+" : "−"}
                          {Math.abs(x.amount).toLocaleString()}
                        </td>
                        <td className="py-2 text-right text-xs text-[var(--muted)]">{x.balanceAfter.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Referral */}
          <section className="grid gap-3 rounded-2xl border border-[var(--line)] bg-white/80 p-5">
            <h2 className="font-display text-lg font-semibold">{t("referTitle")}</h2>
            <p className="text-sm text-[var(--muted)]">
              {t("referBody", { you: data.settings.referrerCoins, friend: data.settings.refereeCoins })}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded-lg bg-[var(--mist)] px-3 py-2 text-sm font-bold tracking-wider">{data.referral.code}</code>
              <input readOnly value={link} aria-label={t("referLink")} className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-xs" />
              <button type="button" className={ghostBtn} onClick={() => void copyLink()}>
                {t("copy")}
              </button>
            </div>
            <p className="text-xs text-[var(--muted)]">{t("referStats", { joined: data.referral.joined, rewarded: data.referral.rewarded })}</p>
          </section>
        </div>
      )}
    </CustomerShell>
  );
}
