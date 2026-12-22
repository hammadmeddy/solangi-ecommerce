"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { useDialog } from "@/components/ui/Dialog";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, FilterTabs, StatCard, StatusPill, ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";
import { apiSend } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import type { LedgerRow, SellerBalance } from "@/lib/earnings";
import type { ClientPayout, ClientPayoutAccount } from "@/lib/seller-payouts";
import { SellerShell } from "./SellerShell";
import { SellerCommissionRates } from "./SellerCommissionRates";

type Method = "jazzcash" | "easypaisa" | "bank";
type Wallet = {
  balance: SellerBalance;
  holdDays: number;
  rules: { minPkr: number; maxPkr: number; feePkr: number; methods: Method[]; enabled: boolean };
  accounts: ClientPayoutAccount[];
  payouts: ClientPayout[];
  ledger: LedgerRow[];
  sales: { lineId: string; order: string; name: string; category: string; qty: number; grossPkr: number; commissionPkr: number; refundPkr: number; netPkr: number; state: string; deliveredAt: string; clearsAt: string | null }[];
};
type Tab = "history" | "sales" | "withdrawals" | "accounts";
const PAYOUT_STATES = ["pending", "under_review", "approved", "processing", "paid", "rejected", "failed", "reversed"];

export function SellerEarnings() {
  const to = useTranslations("Ops");
  return (
    <SellerShell title={to("walletTitle")} subtitle={to("walletSub")}>
      <WalletView />
    </SellerShell>
  );
}

function WalletView() {
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  const { data, failed, reload } = useApi<Wallet>("/api/seller/wallet");
  const [tab, setTab] = useState<Tab>("history");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [state, setState] = useState("");
  if (failed && !data) return <EmptyState>{to("loadFailed")}</EmptyState>;
  if (!data) return <PremiumLoader variant="panel" label={to("loading")} />;

  const b = data.balance;
  const inDates = (iso: string) => {
    const day = new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
    return (!from || day >= from) && (!until || day <= until);
  };
  const range = new URLSearchParams({ ...(from ? { from } : {}), ...(until ? { to: until } : {}) }).toString();
  const cats = new Map<string, { gross: number; commission: number }>();
  for (const s of data.sales.filter((x) => inDates(x.deliveredAt))) {
    const c = cats.get(s.category) ?? { gross: 0, commission: 0 };
    cats.set(s.category, { gross: c.gross + s.grossPkr, commission: c.commission + s.commissionPkr });
  }
  const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 1000) / 10}%` : "0%");

  return (
    <>
      <div className="mb-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={to("available")} value={format(b.availablePkr)} hint={b.availablePkr < 0 ? to("negativeHint") : to("availableHint")} />
        <StatCard label={to("held")} value={format(b.heldPkr)} hint={to("heldHint", { days: data.holdDays })} />
        <StatCard label={to("onTheWay")} value={format(b.openPkr)} hint={to("onTheWayHint")} />
        <StatCard label={to("beingPaid")} value={format(b.pendingPayoutPkr)} hint={to("paidSoFar", { amount: format(b.paidPkr) })} />
      </div>
      <p className="mb-6 text-sm text-[var(--muted)]">
        {to("sums", { gross: format(b.grossPkr), commission: format(b.commissionPkr), refunds: format(b.refundPkr), net: format(b.netPkr) })}
        {b.adjustPkr ? ` · ${to("rewardsAdded", { amount: format(b.adjustPkr) })}` : ""}
      </p>
      <WithdrawForm data={data} onDone={reload} onAccounts={() => setTab("accounts")} />

      <FilterTabs<Tab>
        value={tab}
        onChange={setTab}
        options={(["history", "sales", "withdrawals", "accounts"] as const).map((v) => ({ value: v, label: to(`wallet_${v}`) }))}
      />
      {tab !== "accounts" ? (
        <div className="mb-4 flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs font-medium">
            {to("from")}
            <input type="date" value={from} max={until || undefined} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
          </label>
          <label className="grid gap-1 text-xs font-medium">
            {to("until")}
            <input type="date" value={until} min={from || undefined} onChange={(e) => setUntil(e.target.value)} className={inputClass} />
          </label>
          {tab === "withdrawals" ? (
            <select value={state} onChange={(e) => setState(e.target.value)} aria-label={to("status")} className={inputClass}>
              <option value="">{to("all")}</option>
              {PAYOUT_STATES.map((s) => (
                <option key={s} value={s}>
                  {to(`payout.${s}`)}
                </option>
              ))}
            </select>
          ) : null}
          <a href={`/api/seller/wallet/statement?format=csv&${range}`} className={ghostBtn}>
            {to("csv")}
          </a>
          <a href={`/api/seller/wallet/statement?${range}`} target="_blank" rel="noreferrer" className={ghostBtn}>
            {to("printPdf")}
          </a>
        </div>
      ) : null}

      {tab === "history" ? (
        <List empty={to("ledgerEmpty")}>
          {data.ledger
            .filter((r) => inDates(r.at))
            .map((r) => (
              <li key={r.ref} className="flex flex-wrap justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-2.5 text-sm">
                <span>
                  <strong>{to(`ledger.${r.kind}`)}</strong> · {r.about}
                  <span className="block text-xs text-[var(--muted)]">
                    <span dir="ltr">{r.ref}</span> · {new Date(r.at).toLocaleString()}
                  </span>
                </span>
                <span className="text-end">
                  <strong className={r.amountPkr < 0 ? "text-[var(--sale)]" : "text-[var(--teal)]"} dir="ltr">
                    {r.amountPkr < 0 ? "−" : "+"}
                    {format(Math.abs(r.amountPkr))}
                  </strong>
                  <span className="block text-xs text-[var(--muted)]">{to("balanceAfter", { amount: format(r.balancePkr) })}</span>
                </span>
              </li>
            ))}
        </List>
      ) : null}

      {tab === "sales" ? (
        <>
          {cats.size ? (
            <Table
              head={[to("category"), to("sales"), to("commission"), "%"]}
              rows={[...cats.entries()].map(([name, c]) => [name || "-", format(c.gross), format(c.commission), pct(c.commission, c.gross)])}
            />
          ) : null}
          <Table
            empty={to("ledgerEmpty")}
            head={[to("order"), to("product"), to("sales"), to("commission"), to("refund"), to("net"), to("status")]}
            textColumns={2}
            rows={data.sales
              .filter((s) => inDates(s.deliveredAt))
              .map((s) => [
                `${s.order}\n${s.deliveredAt.slice(0, 10)}`,
                `${s.name} × ${s.qty}`,
                format(s.grossPkr),
                `${format(s.commissionPkr)}\n${pct(s.commissionPkr, s.grossPkr)}`,
                s.refundPkr ? format(s.refundPkr) : "-",
                format(s.netPkr),
                s.state === "held" ? to("heldUntil", { date: (s.clearsAt ?? "").slice(0, 10) }) : to("cleared"),
              ])}
          />
          <SellerCommissionRates />
        </>
      ) : null}

      {tab === "withdrawals" ? (
        <List empty={to("payoutsEmpty")}>
          {data.payouts
            .filter((p) => inDates(p.createdAt) && (!state || p.status === state))
            .map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold">
                    <span dir="ltr">{p.ref}</span> · {format(p.amountPkr)}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {p.createdAt.slice(0, 10)}
                    {p.method ? ` · ${to(`method.${p.method}`)} ${p.accountNumber}` : ""}
                    {p.feePkr ? ` · ${to("feeLine", { fee: format(p.feePkr), send: format(p.sendPkr) })}` : ""}
                    {p.paidRef ? ` · ${to("reference")}: ${p.paidRef}` : ""}
                    {p.note ? ` · ${p.note}` : ""}
                  </p>
                  {p.reason ? <p className="text-xs text-[var(--sale)]">{p.reason}</p> : null}
                </div>
                <div className="flex items-center gap-3">
                  <StatusPill status={p.status} label={to(`payout.${p.status}`)} />
                  {p.status === "paid" ? (
                    <a href={`/api/seller/payouts/${p.id}/receipt`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[var(--teal)] hover:underline">
                      {to("receipt")}
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
        </List>
      ) : null}

      {tab === "accounts" ? <Accounts data={data} onDone={reload} /> : null}
    </>
  );
}

function List({ children, empty }: { children: React.ReactNode[]; empty: string }) {
  return children.length ? <ul className="grid gap-2">{children}</ul> : <EmptyState>{empty}</EmptyState>;
}

/** A small table that scrolls sideways on phones; "\n" in a cell starts a second, lighter line. */
export function Table({ head, rows, empty, textColumns = 1 }: { head: string[]; rows: string[][]; empty?: string; textColumns?: number }) {
  if (!rows.length) return empty ? <EmptyState>{empty}</EmptyState> : null;
  const side = (i: number) => (i < textColumns ? "text-start" : "text-end");
  return (
    <div className="mb-5 overflow-x-auto rounded-xl border border-[var(--line)]">
      <table className="w-full text-sm">
        <thead className="bg-[var(--mist)]/60 text-xs text-[var(--muted)]">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`whitespace-nowrap px-3 py-2 ${side(i)}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={n} className="border-t border-[var(--line)]">
              {r.map((c, i) => {
                const [main, more] = c.split("\n");
                return (
                  <td key={i} className={`px-3 py-2 ${side(i)} ${i < textColumns ? "min-w-28" : "whitespace-nowrap tabular-nums"}`}>
                    {main}
                    {more ? <span className="block text-xs text-[var(--muted)]">{more}</span> : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WithdrawForm({ data, onDone, onAccounts }: { data: Wallet; onDone: () => Promise<void>; onAccounts: () => void }) {
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const usable = data.accounts.filter((a) => a.status === "verified" && data.rules.methods.includes(a.method as Method));
  const [account, setAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const { rules, balance } = data;
  const chosen = usable.find((a) => a.id === account) ?? usable.find((a) => a.isDefault) ?? usable[0];
  const value = Number(amount) || 0;
  const open = data.payouts.some((p) => p.source === "seller" && ["pending", "under_review", "approved", "processing"].includes(p.status));
  const most = Math.min(balance.availablePkr, rules.maxPkr || Infinity);

  const why = !rules.enabled
    ? to("withdrawOff")
    : open
      ? to("withdrawOpen")
      : balance.availablePkr < rules.minPkr
        ? to("withdrawMin", { amount: format(rules.minPkr) })
        : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!chosen) return;
    const ok = await dialog.confirm(
      to("withdrawConfirm", { amount: format(value), send: format(value - rules.feePkr), account: `${to(`method.${chosen.method}`)} ${chosen.accountNumber}` }),
    );
    if (!ok) return;
    setBusy(true);
    try {
      await apiSend("POST", "/api/seller/payouts", { accountId: chosen.id, amountPkr: value });
      toast.success(to("withdrawSent"));
      setAmount("");
      await onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : to("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-8 rounded-xl border border-[var(--line)] bg-[var(--mist)]/40 p-4">
      <h2 className="font-display text-xl font-semibold">{to("withdrawTitle")}</h2>
      {why ? (
        <p className="mt-1 text-sm text-[var(--muted)]">{why}</p>
      ) : !chosen ? (
        <p className="mt-1 text-sm text-[var(--muted)]">
          {data.accounts.some((a) => a.status === "pending") ? to("accountWaiting") : to("accountFirst")}{" "}
          <button type="button" className="font-semibold text-[var(--teal)] hover:underline" onClick={onAccounts}>
            {to("wallet_accounts")}
          </button>
        </p>
      ) : (
        <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs font-medium">
            {to("amount")}
            <input type="number" required min={rules.minPkr} max={most} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputClass} w-36`} />
          </label>
          <label className="grid gap-1 text-xs font-medium">
            {to("sendTo")}
            <select value={chosen.id} onChange={(e) => setAccount(e.target.value)} className={inputClass}>
              {usable.map((a) => (
                <option key={a.id} value={a.id}>
                  {to(`method.${a.method}`)} {a.accountNumber}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className={ghostBtn} onClick={() => setAmount(String(most))}>
            {to("withdrawAll")}
          </button>
          <button type="submit" disabled={busy} className={primaryBtn}>
            {to("withdraw")}
          </button>
          <p className="basis-full text-xs text-[var(--muted)]">
            {to("withdrawRules", { min: format(rules.minPkr), fee: format(rules.feePkr) })}
            {rules.maxPkr ? ` · ${to("withdrawMax", { amount: format(rules.maxPkr) })}` : ""}
          </p>
        </form>
      )}
    </section>
  );
}

function Accounts({ data, onDone }: { data: Wallet; onDone: () => Promise<void> }) {
  const to = useTranslations("Ops");
  const toast = useToast();
  const dialog = useDialog();
  const empty = { method: data.rules.methods[0] ?? "bank", accountTitle: "", accountNumber: "", bankName: "", password: "" };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
      toast.success(to("saved"));
      await onDone();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : to("failed"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const input = (key: "accountTitle" | "accountNumber" | "bankName" | "password", more: object = {}) => (
    <label className="grid gap-1 text-xs font-medium">
      {to(key === "accountNumber" && form.method !== "bank" ? "mobileNumber" : key)}
      <input required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={inputClass} {...more} />
    </label>
  );

  return (
    <div className="grid gap-5">
      {data.accounts.length ? (
        <ul className="grid gap-2">
          {data.accounts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
              <div>
                <p className="font-semibold">
                  {to(`method.${a.method}`)} <span dir="ltr">{a.accountNumber}</span> {a.isDefault ? `· ${to("default")}` : ""}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {a.accountTitle}
                  {a.bankName ? ` · ${a.bankName}` : ""}
                </p>
                {a.note ? <p className="text-xs text-[var(--sale)]">{a.note}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={a.status === "verified" ? "approved" : a.status} label={to(`account_${a.status}`)} />
                {!a.isDefault ? (
                  <button type="button" disabled={busy} className={ghostBtn} onClick={() => void run(() => apiSend("PATCH", `/api/seller/payout-accounts/${a.id}`))}>
                    {to("makeDefault")}
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={busy}
                  className={ghostBtn}
                  onClick={async () => {
                    if (await dialog.confirm({ message: to("removeAccount"), tone: "danger" })) void run(() => apiSend("DELETE", `/api/seller/payout-accounts/${a.id}`));
                  }}
                >
                  {to("remove")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="grid gap-3 rounded-xl border border-[var(--line)] p-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => apiSend("POST", "/api/seller/payout-accounts", form))) setForm(empty);
        }}
      >
        <h2 className="font-semibold sm:col-span-2">{to("addAccount")}</h2>
        <label className="grid gap-1 text-xs font-medium">
          {to("payBy")}
          <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as Method })} className={inputClass}>
            {data.rules.methods.map((m) => (
              <option key={m} value={m}>
                {to(`method.${m}`)}
              </option>
            ))}
          </select>
        </label>
        {input("accountTitle", { minLength: 3, maxLength: 80 })}
        {input("accountNumber", { maxLength: 34, dir: "ltr" })}
        {form.method === "bank" ? input("bankName", { maxLength: 60 }) : null}
        {input("password", { type: "password", autoComplete: "current-password" })}
        <p className="text-xs text-[var(--muted)] sm:col-span-2">{to("accountHow")}</p>
        <button type="submit" disabled={busy} className={`${primaryBtn} w-fit`}>
          {to("addAccount")}
        </button>
      </form>
    </div>
  );
}
