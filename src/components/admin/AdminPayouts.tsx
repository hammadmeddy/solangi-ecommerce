"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { AdminShell } from "./AdminShell";
import { EmptyState, FilterTabs, StatusPill, dangerBtn, ghostBtn, inputClass, primaryBtn } from "./AdminBits";
import { apiSend } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { UiDropdown } from "@/components/ui/UiDropdown";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { Table } from "@/components/seller/SellerEarnings";
import type { SellerBalance } from "@/lib/earnings";
import type { ClientPayout, ClientPayoutAccount } from "@/lib/seller-payouts";

type PayoutRow = ClientPayout & { sellerId: string; storeName: string };
type AccountRow = ClientPayoutAccount & { sellerId: string; storeName: string; ownerName: string; phone: string };
type Data = { sellers: { userId: string; name: string; phone: string; balance?: SellerBalance }[]; payouts: PayoutRow[]; accounts: AccountRow[] };

/** Buttons offered at each step; the server checks the same moves. */
const NEXT: Record<string, string[]> = {
  pending: ["review", "approve", "reject"],
  under_review: ["approve", "reject"],
  approved: ["process", "paid", "reject"],
  processing: ["paid", "fail"],
  paid: ["reverse"],
};
const BAD = ["reject", "fail", "reverse"];
const small = "!px-3.5 !py-1.5 !text-xs";
type Tab = "open" | "accounts" | "all" | "balances";

export function AdminPayouts() {
  const t = useTranslations("Admin");
  return (
    <AdminShell title={t("payoutsTitle")} subtitle={t("payoutsSub")}>
      <Payouts />
    </AdminShell>
  );
}

function Payouts() {
  const t = useTranslations("Admin");
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const { data, failed, reload } = useApi<Data>("/api/admin/payouts");
  const [tab, setTab] = useState<Tab>("open");
  const [form, setForm] = useState({ sellerId: "", amountPkr: 0, periodLabel: "", note: "" });
  const [busy, setBusy] = useState(false);
  if (failed && !data) return <EmptyState>{t("payoutsLoadFailed")}</EmptyState>;
  if (!data) return <PremiumLoader variant="panel" label={t("loading")} />;

  const open = data.payouts.filter((p) => NEXT[p.status] && p.status !== "paid");
  const waiting = data.accounts.filter((a) => a.status === "pending");
  const selected = data.sellers.find((s) => s.userId === form.sellerId);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      await reload();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("payoutFailed"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function move(p: PayoutRow, action: string) {
    const about = { amount: format(p.sendPkr), store: p.storeName };
    let extra = {};
    if (action === "paid") {
      const paidRef = await dialog.prompt({ message: to("paidAsk", about), minLength: 3, multiline: false });
      if (!paidRef) return;
      extra = { paidRef };
    } else if (BAD.includes(action)) {
      const reason = await dialog.prompt({ message: to(action === "reject" ? "payoutRejectAsk" : action === "fail" ? "failAsk" : "reverseAsk", about), minLength: 3, tone: "danger" });
      if (!reason) return;
      extra = { reason };
    }
    await run(() => apiSend("PATCH", `/api/admin/payouts/${p.id}`, { action, ...extra }), to("payoutMoved"));
  }

  async function account(a: AccountRow, action: "verify" | "reject") {
    let note: string | null | undefined;
    if (action === "reject") {
      note = await dialog.prompt({ message: to("accountRejectAsk", { store: a.storeName }), minLength: 3, tone: "danger" });
      if (!note) return;
    }
    await run(() => apiSend("PATCH", `/api/admin/payout-accounts/${a.id}`, { action, note }), to("saved"));
  }

  async function record(e: FormEvent) {
    e.preventDefault();
    if (await run(() => apiSend("POST", "/api/admin/payouts", form), t("payoutRecorded"))) {
      setForm({ sellerId: "", amountPkr: 0, periodLabel: "", note: "" });
      setTab("open");
    }
  }

  const list = (rows: PayoutRow[]) =>
    rows.length === 0 ? (
      <EmptyState>{t("payoutsEmpty")}</EmptyState>
    ) : (
      <ul className="grid gap-2">
        {rows.map((p) => (
          <li key={p.id} className="rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              <span dir="ltr">{p.ref}</span> {p.storeName} · {format(p.amountPkr)}
              <StatusPill status={p.status} label={to(`payout.${p.status}`)} />
              {p.source === "seller" ? <span className="text-xs font-medium text-[var(--muted)]">{to("askedBySeller")}</span> : null}
            </p>
            {p.method ? (
              <p className="mt-1">
                {to("sendLine", { amount: format(p.sendPkr) })} {to(`method.${p.method}`)} <strong dir="ltr">{p.accountNumber}</strong> · {p.accountTitle}
                {p.bankName ? ` · ${p.bankName}` : ""}
                {p.feePkr ? ` · ${to("feeOnly", { fee: format(p.feePkr) })}` : ""}
              </p>
            ) : (
              <p className="mt-1 text-xs text-amber-800">{to("noAccount")}</p>
            )}
            <p className="text-xs text-[var(--muted)]">
              {[p.createdAt.slice(0, 10), p.periodLabel, p.paidAt ? `${t("paidOn")} ${p.paidAt.slice(0, 10)}` : "", p.paidRef ? `${to("reference")}: ${p.paidRef}` : "", p.note, p.reason].filter(Boolean).join(" · ")}
            </p>
            {NEXT[p.status] ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {NEXT[p.status].map((a) => (
                  <button key={a} type="button" disabled={busy} className={`${BAD.includes(a) ? dangerBtn : a === "paid" ? primaryBtn : ghostBtn} ${small}`} onClick={() => void move(p, a)}>
                    {to(`payoutDo.${a}`)}
                  </button>
                ))}
                {p.status === "pending" && p.source === "admin" ? (
                  <button
                    type="button"
                    disabled={busy}
                    className={`${ghostBtn} ${small}`}
                    onClick={async () => {
                      if (await dialog.confirm({ message: t("payoutDeleteConfirm"), tone: "danger" })) void run(() => apiSend("DELETE", `/api/admin/payouts/${p.id}`), to("saved"));
                    }}
                  >
                    {t("delete")}
                  </button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    );

  return (
    <>
      <FilterTabs<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "open", label: to("payTabOpen"), count: open.length },
          { value: "accounts", label: to("payTabAccounts"), count: waiting.length },
          { value: "all", label: to("payTabAll") },
          { value: "balances", label: t("balances") },
        ]}
      />
      {tab === "open" ? list(open) : null}
      {tab === "all" ? list(data.payouts) : null}

      {tab === "accounts" ? (
        data.accounts.length === 0 ? (
          <EmptyState>{to("accountsEmpty")}</EmptyState>
        ) : (
          <>
            <p className="mb-3 text-sm text-[var(--muted)]">{to("accountsHow")}</p>
            <ul className="grid gap-2">
              {[...waiting, ...data.accounts.filter((a) => a.status !== "pending")].map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
                  <div>
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {a.storeName} <StatusPill status={a.status === "verified" ? "approved" : a.status} label={to(`account_${a.status}`)} />
                    </p>
                    <p>
                      {to(`method.${a.method}`)} <strong dir="ltr">{a.accountNumber}</strong> · {a.accountTitle}
                      {a.bankName ? ` · ${a.bankName}` : ""}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      {to("ownerLine", { name: a.ownerName, phone: a.phone })}
                      {a.note ? ` · ${a.note}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {a.status !== "verified" ? (
                      <button type="button" disabled={busy} className={`${primaryBtn} ${small}`} onClick={() => void account(a, "verify")}>
                        {to("verify")}
                      </button>
                    ) : null}
                    {a.status !== "rejected" ? (
                      <button type="button" disabled={busy} className={`${dangerBtn} ${small}`} onClick={() => void account(a, "reject")}>
                        {t("reject")}
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )
      ) : null}

      {tab === "balances" ? (
        <>
          <Table
            empty={t("sellersEmpty")}
            head={[t("storeLabel"), t("sellerSales"), t("commission"), to("refund"), to("held"), t("paid"), t("sellerAvailable")]}
            rows={data.sellers.map((s) => {
              const b = s.balance;
              return [s.name, ...[b?.grossPkr, b?.commissionPkr, b?.refundPkr, b?.heldPkr, b?.paidPkr, b?.availablePkr].map((v) => format(v ?? 0))];
            })}
          />
          <form onSubmit={record} className="grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--cream)]/40 p-4">
            <h2 className="text-sm font-semibold">{t("recordPayout")}</h2>
            <p className="text-xs text-[var(--muted)]">{to("recordHow")}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <UiDropdown
                variant="field"
                ariaLabel={t("storeLabel")}
                label={t("storeLabel")}
                value={form.sellerId}
                options={[{ value: "", label: t("chooseSeller") }, ...data.sellers.map((s) => ({ value: s.userId, label: s.name }))]}
                onChange={(sellerId) => setForm({ ...form, sellerId, amountPkr: Math.max(0, data.sellers.find((s) => s.userId === sellerId)?.balance?.availablePkr ?? 0) })}
              />
              <label className="grid gap-1 text-xs font-medium">
                {t("amountPkr")}
                <input
                  type="number"
                  min={1}
                  max={selected?.balance?.availablePkr ?? undefined}
                  value={form.amountPkr || ""}
                  onChange={(e) => setForm({ ...form, amountPkr: Number(e.target.value) || 0 })}
                  className={inputClass}
                />
              </label>
              <label className="grid gap-1 text-xs font-medium">
                {t("period")}
                <input value={form.periodLabel} maxLength={60} placeholder={t("periodPh")} onChange={(e) => setForm({ ...form, periodLabel: e.target.value })} className={inputClass} />
              </label>
            </div>
            <input value={form.note} maxLength={180} placeholder={t("payoutNotePh")} aria-label={t("note")} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputClass} />
            <button type="submit" disabled={busy || !form.sellerId || form.amountPkr <= 0} className={`${primaryBtn} justify-self-start`}>
              {t("recordPayout")}
            </button>
          </form>
        </>
      ) : null}
    </>
  );
}
