"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { dangerBtn, EmptyState, FilterTabs, ghostBtn, inputClass, primaryBtn, StatusPill } from "./AdminBits";
import { apiGet, apiSend } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import type { ClientCoinWithdrawal } from "@/lib/coin-withdrawals";

export type Grant = {
  id: string;
  level: number;
  rankName: string;
  amountPkr: number;
  gift: string;
  status: string;
  adminNote: string;
  createdAt: string;
  decidedAt: string | null;
  customer: { id: string; name: string; phone: string };
};

type GStatus = "pending" | "approved" | "completed" | "rejected" | "";

/** Approve rank rewards (cash to wallet), mark gifts delivered, or reject. */
export function RewardDistribution({ grants, onChanged }: { grants: Grant[]; onChanged: () => Promise<void> }) {
  const t = useTranslations("Admin");
  const tr = useTranslations("Rewards");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [filter, setFilter] = useState<GStatus>("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const rows = filter ? grants.filter((g) => g.status === filter) : grants;
  const count = (s: string) => grants.filter((g) => g.status === s).length;

  async function act(g: Grant, action: "approve" | "deliver" | "reject") {
    let note: string | undefined;
    if (action === "reject") {
      note = (await dialog.prompt({ message: t("rewardRejectPrompt"), tone: "danger", minLength: 1 })) ?? undefined;
      if (!note) return;
    } else if (action === "approve" && !(await dialog.confirm({ message: t("rewardApproveConfirm", { name: g.customer.name, rank: g.rankName }) }))) {
      return;
    }
    setBusyId(g.id);
    try {
      await apiSend("PATCH", `/api/admin/rewards/grants/${g.id}`, { action, ...(note ? { note } : {}) });
      toast.success(t("rewardUpdated"), t("customerNotified"));
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <FilterTabs<GStatus>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "pending", label: tr("rStatus.pending"), count: count("pending") },
          { value: "approved", label: tr("rStatus.approved"), count: count("approved") },
          { value: "completed", label: tr("rStatus.completed") },
          { value: "rejected", label: tr("rStatus.rejected") },
          { value: "", label: t("filterAll") },
        ]}
      />
      {rows.length === 0 ? (
        <EmptyState>{t("rewardHistoryEmpty")}</EmptyState>
      ) : (
        <ul className="grid gap-2">
          {rows.map((g) => (
            <li key={g.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {g.customer.name} · {g.rankName}
                    <StatusPill status={g.status} label={tr(`rStatus.${g.status}`)} />
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {g.customer.phone} · {t("reachedOn", { date: g.createdAt.slice(0, 10) })}
                    {g.decidedAt ? ` · ${t("decidedOn", { date: g.decidedAt.slice(0, 10) })}` : ""}
                  </p>
                  <p className="mt-1">
                    {g.amountPkr ? <strong>{format(g.amountPkr)}</strong> : null}
                    {g.amountPkr && g.gift ? " + " : ""}
                    {g.gift ? <strong>🎁 {g.gift}</strong> : null}
                  </p>
                  {g.adminNote ? <p className="mt-1 text-xs">{g.adminNote}</p> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {g.status === "pending" ? (
                    <>
                      <button type="button" disabled={busyId === g.id} className={primaryBtn} onClick={() => void act(g, "approve")}>
                        {t("approve")}
                      </button>
                      <button type="button" disabled={busyId === g.id} className={dangerBtn} onClick={() => void act(g, "reject")}>
                        {t("reject")}
                      </button>
                    </>
                  ) : null}
                  {g.status === "approved" ? (
                    <button type="button" disabled={busyId === g.id} className={primaryBtn} onClick={() => void act(g, "deliver")}>
                      {t("giftDelivered")}
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-[var(--muted)]">{t("rewardHow")}</p>
    </>
  );
}

type CStatus = "pending" | "approved" | "completed" | "rejected" | "";

/** Customers cashing out SBI Coins. */
export function CoinCashOuts({ onChanged }: { onChanged: () => Promise<void> }) {
  const t = useTranslations("Admin");
  const tr = useTranslations("Rewards");
  const tw = useTranslations("Wallet");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [rows, setRows] = useState<ClientCoinWithdrawal[]>([]);
  const [filter, setFilter] = useState<CStatus>("pending");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const d = await apiGet<{ withdrawals: ClientCoinWithdrawal[] }>("/api/admin/rewards/withdrawals").catch(() => null);
    if (d) setRows(d.withdrawals);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(w: ClientCoinWithdrawal, action: "approve" | "complete" | "reject") {
    const body: Record<string, string> = { action };
    if (action === "complete") {
      const ref = await dialog.prompt({ message: t("withdrawalPaidPrompt", { amount: format(w.valuePkr), account: w.accountNumber }), minLength: 1, multiline: false });
      if (!ref) return;
      body.paidRef = ref;
    }
    if (action === "reject") {
      const note = await dialog.prompt({ message: t("cashOutRejectPrompt"), tone: "danger", minLength: 1 });
      if (!note) return;
      body.note = note;
    }
    setBusyId(w.id);
    try {
      await apiSend("PATCH", `/api/admin/rewards/withdrawals/${w.id}`, body);
      toast.success(t("withdrawalSaved"), t("customerNotified"));
      await Promise.all([load(), onChanged()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("withdrawalSaveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  const visible = filter ? rows.filter((w) => w.status === filter) : rows;
  const count = (s: string) => rows.filter((w) => w.status === s).length;
  return (
    <>
      <FilterTabs<CStatus>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "pending", label: tr("cStatus.pending"), count: count("pending") },
          { value: "approved", label: tr("cStatus.approved"), count: count("approved") },
          { value: "completed", label: tr("cStatus.completed") },
          { value: "rejected", label: tr("cStatus.rejected") },
          { value: "", label: t("filterAll") },
        ]}
      />
      {visible.length === 0 ? (
        <EmptyState>{t("withdrawalsEmpty")}</EmptyState>
      ) : (
        <ul className="grid gap-3">
          {visible.map((w) => (
            <li key={w.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 p-4 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                🪙 {w.coins.toLocaleString()} → {format(w.valuePkr)} · {tw(`methods.${w.method}`)}
                <StatusPill status={w.status} label={tr(`cStatus.${w.status}`)} />
              </p>
              <p className="text-xs text-[var(--muted)]">
                {w.id} · {w.createdAt.slice(0, 10)}
                {w.customer ? ` · ${w.customer.name} · ${w.customer.phone}` : ""}
              </p>
              <p className="mt-2 rounded-lg bg-white/80 px-3 py-2 text-xs">
                {w.accountTitle} · <span className="font-mono">{w.accountNumber}</span>
                {w.bankName ? ` · ${w.bankName}` : ""}
                {w.paidRef ? ` · ${tw("reference")}: ${w.paidRef}` : ""}
              </p>
              {w.adminNote ? <p className="mt-1 text-xs">{w.adminNote}</p> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {w.status === "pending" ? (
                  <button type="button" disabled={busyId === w.id} className={primaryBtn} onClick={() => void act(w, "approve")}>
                    {t("approve")}
                  </button>
                ) : null}
                {w.status === "approved" ? (
                  <button type="button" disabled={busyId === w.id} className={primaryBtn} onClick={() => void act(w, "complete")}>
                    {t("markPaid")}
                  </button>
                ) : null}
                {w.status === "pending" || w.status === "approved" ? (
                  <button type="button" disabled={busyId === w.id} className={dangerBtn} onClick={() => void act(w, "reject")}>
                    {t("reject")}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-[var(--muted)]">{t("cashOutHow")}</p>
    </>
  );
}

type Txn = {
  id: string;
  amount: number;
  balanceAfter: number;
  kind: string;
  note: string;
  refId: string | null;
  createdAt: string;
  customer: { id: string; name: string; phone: string };
};
const KINDS = ["", "earned", "redeemed", "redeem_refund", "reversed", "referral", "admin_credit", "admin_debit", "withdrawal", "withdrawal_reversal"];

/** Every customer's SBI Coin movements. */
export function CoinTransactions() {
  const t = useTranslations("Admin");
  const tr = useTranslations("Rewards");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Txn[]>([]);

  const load = useCallback(async (k: string, search: string) => {
    const params = new URLSearchParams();
    if (k) params.set("kind", k);
    if (search) params.set("q", search);
    const d = await apiGet<{ transactions: Txn[] }>(`/api/admin/rewards/transactions?${params}`).catch(() => null);
    if (d) setRows(d.transactions);
  }, []);
  useEffect(() => {
    void load(kind, q.trim());
    // q is applied on submit only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, load]);

  return (
    <>
      <form
        className="mb-3 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load(kind, q.trim());
        }}
      >
        <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputClass} aria-label={t("txnKind")}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {k ? tr(`kind.${k}`) : t("filterAll")}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("txnSearch")}
          aria-label={t("txnSearch")}
          className={`${inputClass} min-w-0 flex-1`}
        />
        <button type="submit" className={ghostBtn}>
          {t("search")}
        </button>
      </form>
      {rows.length === 0 ? (
        <EmptyState>{tr("historyEmpty")}</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-[var(--muted)]">
              <tr>
                <th className="py-1 font-medium">{tr("colDate")}</th>
                <th className="py-1 font-medium">{t("rCustomer")}</th>
                <th className="py-1 font-medium">{tr("colType")}</th>
                <th className="py-1 font-medium">{tr("colOrder")}</th>
                <th className="py-1 text-right font-medium">{tr("colCoins")}</th>
                <th className="py-1 text-right font-medium">{tr("colBalance")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id} className="border-t border-[var(--line)] align-top">
                  <td className="py-1.5 text-xs">{new Date(x.createdAt).toLocaleString()}</td>
                  <td className="py-1.5">
                    {x.customer.name}
                    <span className="block text-xs text-[var(--muted)]">{x.customer.phone}</span>
                  </td>
                  <td className="py-1.5">
                    {tr(`kind.${x.kind}`)}
                    {x.note ? <span className="block text-xs text-[var(--muted)]">{x.note}</span> : null}
                  </td>
                  <td className="py-1.5 text-xs">{x.refId ?? "—"}</td>
                  <td className={`py-1.5 text-right font-semibold ${x.amount > 0 ? "text-[var(--teal)]" : "text-[var(--sale)]"}`}>
                    {x.amount > 0 ? "+" : "−"}
                    {Math.abs(x.amount).toLocaleString()}
                  </td>
                  <td className="py-1.5 text-right text-xs text-[var(--muted)]">{x.balanceAfter.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
