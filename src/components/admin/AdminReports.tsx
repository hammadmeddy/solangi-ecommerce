"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AdminShell } from "./AdminShell";
import { EmptyState, ghostBtn, inputClass, StatCard } from "./AdminBits";
import { apiGet } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";

type Report = {
  range: { from: string; to: string };
  summary: {
    orders: number;
    cancelled: number;
    grossPkr: number;
    avgOrderPkr: number;
    discountPkr: number;
    deliveredOrders: number;
    deliveredPkr: number;
    commissionPkr: number;
    refunds: number;
    refundsPkr: number;
    newCustomers: number;
    buyingCustomers: number;
    walletPaidPkr: number;
    withdrawalsPaid: number;
    withdrawalsPaidPkr: number;
    walletBalancesPkr: number;
    coinsAwarded: number;
    coinDiscountPkr: number;
    rankRewards: number;
    rankRewardsPkr: number;
  };
  byDay: { date: string; orders: number; grossPkr: number }[];
  topProducts: { productId: string | null; name: string; qty: number; revenuePkr: number }[];
  topCustomers: { name: string; phone: string; orders: number; spentPkr: number }[];
};

function pkToday(offsetDays = 0) {
  return new Date(Date.now() + 5 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export function AdminReports() {
  const t = useTranslations("Admin");
  const { format } = useCurrency();
  const [from, setFrom] = useState(pkToday(-29));
  const [to, setTo] = useState(pkToday());
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setReport(await apiGet<Report>(`/api/admin/reports?from=${from}&to=${to}`));
      setError("");
    } catch {
      setError(t("reportsLoadFailed"));
    }
  }, [from, to, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const preset = (days: number) => {
    setFrom(pkToday(-(days - 1)));
    setTo(pkToday());
  };

  const s = report?.summary;
  const maxDay = Math.max(1, ...(report?.byDay.map((d) => d.grossPkr) ?? [1]));

  return (
    <AdminShell title={t("reportsTitle")} subtitle={t("reportsSub")}>
      <div className="mb-5 flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-medium">
          {t("from")}
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          {t("to")}
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={inputClass} />
        </label>
        {[7, 30, 90].map((d) => (
          <button key={d} type="button" className={ghostBtn} onClick={() => preset(d)}>
            {t("lastDays", { n: d })}
          </button>
        ))}
        <a href={`/api/admin/reports?from=${from}&to=${to}&format=csv`} className={ghostBtn} download>
          {t("exportCsv")}
        </a>
      </div>

      {error ? <p className="mb-4 text-sm text-[var(--sale)]">{error}</p> : null}
      {!s || !report ? null : (
        <div className="grid gap-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label={t("rOrders")} value={s.orders} hint={t("rCancelled", { n: s.cancelled })} />
            <StatCard label={t("rGross")} value={format(s.grossPkr)} hint={t("rAvg", { amount: format(s.avgOrderPkr) })} />
            <StatCard label={t("rDelivered")} value={format(s.deliveredPkr)} hint={t("rDeliveredOrders", { n: s.deliveredOrders })} />
            <StatCard label={t("rCommission")} value={format(s.commissionPkr)} />
            <StatCard label={t("rDiscounts")} value={format(s.discountPkr)} />
            <StatCard label={t("rRefunds")} value={format(s.refundsPkr)} hint={t("rRefundCount", { n: s.refunds })} />
            <StatCard label={t("rNewCustomers")} value={s.newCustomers} />
            <StatCard label={t("rBuyingCustomers")} value={s.buyingCustomers} />
            <StatCard label={t("rWalletPaid")} value={format(s.walletPaidPkr)} />
            <StatCard
              label={t("rWithdrawalsPaid")}
              value={format(s.withdrawalsPaidPkr)}
              hint={t("rWithdrawalCount", { n: s.withdrawalsPaid })}
            />
            <StatCard label={t("rWalletBalances")} value={format(s.walletBalancesPkr)} hint={t("rWalletBalancesHint")} />
            <StatCard label={t("rCoinsAwarded")} value={`🪙 ${s.coinsAwarded.toLocaleString()}`} />
            <StatCard label={t("rCoinDiscount")} value={format(s.coinDiscountPkr)} />
            <StatCard label={t("rRankRewards")} value={format(s.rankRewardsPkr)} hint={t("rankRewardsCount", { n: s.rankRewards })} />
          </div>

          <section>
            <h2 className="mb-2 font-display text-lg font-semibold">{t("rDaily")}</h2>
            {s.orders === 0 ? (
              <EmptyState>{t("rNoOrders")}</EmptyState>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-white/70 p-3">
                <div className="flex h-40 min-w-full items-end gap-[2px]" style={{ minWidth: report.byDay.length * 10 }}>
                  {report.byDay.map((d) => (
                    <div
                      key={d.date}
                      className="flex-1 rounded-t bg-[var(--teal)] opacity-80 hover:opacity-100"
                      style={{ height: `${Math.max(d.grossPkr ? 3 : 0, (d.grossPkr / maxDay) * 100)}%` }}
                      title={`${d.date}: ${format(d.grossPkr)} · ${t("itemsOrders", { n: d.orders })}`}
                    />
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-[0.65rem] text-[var(--muted)]">
                  <span>{report.range.from}</span>
                  <span>{report.range.to}</span>
                </div>
              </div>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section>
              <h2 className="mb-2 font-display text-lg font-semibold">{t("rTopProducts")}</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-[var(--muted)]">
                  <tr>
                    <th className="py-1 font-medium">{t("rProduct")}</th>
                    <th className="py-1 text-right font-medium">{t("rQty")}</th>
                    <th className="py-1 text-right font-medium">{t("rRevenue")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.topProducts.map((p) => (
                    <tr key={`${p.productId}-${p.name}`} className="border-t border-[var(--line)]">
                      <td className="py-1.5">{p.name}</td>
                      <td className="py-1.5 text-right">{p.qty}</td>
                      <td className="py-1.5 text-right">{format(p.revenuePkr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section>
              <h2 className="mb-2 font-display text-lg font-semibold">{t("rTopCustomers")}</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-[var(--muted)]">
                  <tr>
                    <th className="py-1 font-medium">{t("rCustomer")}</th>
                    <th className="py-1 text-right font-medium">{t("rOrders")}</th>
                    <th className="py-1 text-right font-medium">{t("rSpent")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.topCustomers.map((c) => (
                    <tr key={c.phone} className="border-t border-[var(--line)]">
                      <td className="py-1.5">
                        {c.name}
                        <span className="block text-xs text-[var(--muted)]">{c.phone}</span>
                      </td>
                      <td className="py-1.5 text-right">{c.orders}</td>
                      <td className="py-1.5 text-right">{format(c.spentPkr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
