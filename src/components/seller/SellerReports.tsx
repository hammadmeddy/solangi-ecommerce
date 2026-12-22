"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useSeller } from "@/components/providers/SellerProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, StatCard, ghostBtn, inputClass } from "@/components/admin/AdminBits";
import { useApi } from "@/lib/use-api";
import { MODELS } from "@/lib/marketplace";
import type { SellerReport } from "@/lib/seller-report";
import { SellerShell } from "./SellerShell";
import { Table } from "./SellerEarnings";

const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
const ago = (n: number) => day(new Date(Date.now() - n * 86_400_000));

export function SellerReports() {
  const to = useTranslations("Ops");
  return (
    <SellerShell title={to("reportsTitle")} subtitle={to("reportsSub")}>
      <Reports />
    </SellerShell>
  );
}

function Reports() {
  const to = useTranslations("Ops");
  const tc = useTranslations("Customer");
  const tm = useTranslations("Market");
  const { format } = useCurrency();
  const { listings } = useSeller();
  const [f, setF] = useState({ from: ago(29), to: ago(0), group: "", product: "", category: "", status: "", model: "" });
  const query = useMemo(() => new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString(), [f]);
  const { data, failed } = useApi<{ report: Omit<SellerReport, "orders"> }>(`/api/seller/reports?${query}`);
  const categories = [...new Map(listings.map((l) => [l.categoryId, l.category])).entries()];
  const set = (more: Partial<typeof f>) => setF({ ...f, ...more });
  const r = data?.report;

  const pick = (key: "group" | "product" | "category" | "status" | "model", all: string, options: [string, string][]) => (
    <select aria-label={all} value={f[key]} onChange={(e) => set({ [key]: e.target.value })} className={`${inputClass} max-w-48`}>
      <option value="">{all}</option>
      {options.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
  const presets: [string, string, string][] = [
    ["today", ago(0), ago(0)],
    ["days7", ago(6), ago(0)],
    ["days30", ago(29), ago(0)],
    ["year", `${ago(0).slice(0, 4)}-01-01`, ago(0)],
  ];
  const change = (now: number, before: number) => (before ? to("against", { pct: `${now >= before ? "+" : "−"}${Math.abs(Math.round(((now - before) / before) * 100))}%` }) : to("noBefore"));

  return (
    <>
      <div className="mb-2 flex flex-wrap gap-2">
        {presets.map(([key, from, until]) => (
          <button
            key={key}
            type="button"
            aria-pressed={f.from === from && f.to === until}
            onClick={() => set({ from, to: until })}
            className={`${ghostBtn} !px-3.5 !py-1.5 !text-xs aria-pressed:bg-[var(--ink)] aria-pressed:text-[var(--cream)]`}
          >
            {to(`preset_${key}`)}
          </button>
        ))}
      </div>
      <div className="mb-5 flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-medium">
          {to("from")}
          <input type="date" value={f.from} max={f.to} onChange={(e) => e.target.value && set({ from: e.target.value })} className={inputClass} />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          {to("until")}
          <input type="date" value={f.to} min={f.from} onChange={(e) => e.target.value && set({ to: e.target.value })} className={inputClass} />
        </label>
        {pick("group", to("groupAuto"), (["day", "week", "month", "year"] as const).map((g) => [g, to(`group_${g}`)]))}
        {pick("product", to("allProducts"), listings.map((l) => [l.id, l.name]))}
        {categories.length > 1 ? pick("category", to("allCategories"), categories) : null}
        {pick("status", tm("allStatuses"), ["placed", "packed", "shipped", "delivered", "cancelled"].map((s) => [s, tc(`status.${s}`)]))}
        {pick("model", tm("allModels"), MODELS.map((m) => [m, tm(`model.${m}.short`)]))}
      </div>

      {failed ? <EmptyState>{to("reportFailed")}</EmptyState> : !r ? <PremiumLoader variant="panel" label={to("loading")} /> : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label={to("sales")} value={format(r.summary.salesPkr)} hint={change(r.summary.salesPkr, r.previous.salesPkr)} />
            <StatCard label={to("orders")} value={r.summary.orders} hint={change(r.summary.orders, r.previous.orders)} />
            <StatCard label={to("avgOrder")} value={format(r.summary.avgOrderPkr)} hint={to("unitsSold", { n: r.summary.units })} />
            <StatCard label={to("netDelivered")} value={format(r.money.netPkr)} hint={to("netHint", { commission: format(r.money.commissionPkr), refunds: format(r.money.refundPkr) })} />
          </div>
          {r.insights.length ? (
            <ul className="mb-6 grid gap-2 text-sm">
              {r.insights.map((i) => (
                <li key={i} className="rounded-xl bg-[var(--teal-soft)] px-4 py-2.5">
                  {to(`insight.${i}`, { product: r.products[0]?.name ?? "", pct: i === "cancels" ? r.summary.cancelPct : i === "returns" ? r.summary.returnPct : Math.abs(r.growthPct ?? 0) })}
                </li>
              ))}
            </ul>
          ) : null}
          <SalesChart rows={r.series} />

          <h2 className="mb-2 mt-8 font-display text-xl font-semibold">{to("orderReport")}</h2>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            <StatCard label={to("tabNew")} value={r.summary.newOrders} />
            <StatCard label={to("inProgress")} value={r.summary.processing} />
            <StatCard label={tc("status.delivered")} value={r.summary.delivered} hint={r.summary.avgDeliveryDays != null ? to("avgDays", { n: r.summary.avgDeliveryDays }) : undefined} />
            <StatCard label={tc("status.cancelled")} value={r.summary.cancelled} hint={`${r.summary.cancelPct}%`} />
            <StatCard label={to("returned")} value={r.summary.returned} hint={`${r.summary.returnPct}%`} />
            <StatCard label={to("refunded")} value={r.summary.refunded} />
            <StatCard label={to("cod")} value={r.payments.cod} />
            <StatCard label={to("prepaid")} value={r.payments.prepaid} />
          </div>

          <h2 className="mb-2 font-display text-xl font-semibold">{to("byProduct")}</h2>
          <Table
            empty={to("reportEmpty")}
            head={[to("product"), to("orders"), to("units"), to("sales"), to("commission"), to("views")]}
            rows={r.products.slice(0, 50).map((p) => [p.name, String(p.orders), String(p.units), format(p.salesPkr), format(p.commissionPkr), String(p.views)])}
          />
          {r.products.length ? <p className="-mt-3 mb-5 text-xs text-[var(--muted)]">{to("viewsNote")}</p> : null}
          {r.categories.length > 1 ? (
            <>
              <h2 className="mb-2 font-display text-xl font-semibold">{to("byCategory")}</h2>
              <Table head={[to("category"), to("orders"), to("units"), to("sales"), to("commission")]} rows={r.categories.map((p) => [p.name || "-", String(p.orders), String(p.units), format(p.salesPkr), format(p.commissionPkr)])} />
            </>
          ) : null}
          {r.models.length > 1 ? (
            <>
              <h2 className="mb-2 font-display text-xl font-semibold">{tm("byModel")}</h2>
              <Table head={[tm("modelLabel"), to("orders"), to("units"), to("sales"), to("commission")]} rows={r.models.map((p) => [p.name ? tm(`model.${p.name}.short`) : "-", String(p.orders), String(p.units), format(p.salesPkr), format(p.commissionPkr)])} />
            </>
          ) : null}

          <h2 className="mb-2 font-display text-xl font-semibold">{to("customers")}</h2>
          <p className="mb-6 text-sm">
            {to("customersLine", { total: r.customers.total, fresh: r.customers.fresh, returning: r.customers.returning })}
            {r.customers.cities.length ? ` · ${to("topCities")}: ${r.customers.cities.map((c) => `${c.city} (${c.orders})`).join(", ")}` : ""}
          </p>

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-4">
            <span className="text-sm font-semibold">{to("download")}</span>
            {(["orders", "products", "categories", "periods"] as const).map((what) => (
              <a key={what} href={`/api/seller/reports/export?format=csv&what=${what}&${query}`} className={`${ghostBtn} !px-3.5 !py-1.5 !text-xs`}>
                {to(`csv_${what}`)}
              </a>
            ))}
            <a href={`/api/seller/reports/export?${query}`} target="_blank" rel="noreferrer" className={`${ghostBtn} !px-3.5 !py-1.5 !text-xs`}>
              {to("printPdf")}
            </a>
          </div>
        </>
      )}
    </>
  );
}

/** Round step for the scale: 1, 2 or 5 times a power of ten. */
function niceTop(max: number) {
  if (max <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= max)!;
}

/** Sales per period: one colour, a value on hover, tap or keyboard focus, and the same numbers as a table. */
function SalesChart({ rows }: { rows: { bucket: string; salesPkr: number; orders: number }[] }) {
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  const [at, setAt] = useState<number | null>(null);
  const top = niceTop(Math.max(...rows.map((r) => r.salesPkr), 0));
  const shown = at != null ? rows[at] : null;
  const every = Math.ceil(rows.length / 6);
  const label = (b: string) => (b.length === 10 ? b.slice(5) : b);
  return (
    <figure className="rounded-xl border border-[var(--line)] bg-white p-4">
      <figcaption className="mb-3 flex flex-wrap justify-between gap-2 text-sm">
        <strong>{to("salesOverTime")}</strong>
        <span className="text-[var(--muted)]" aria-live="polite">
          {shown ? `${shown.bucket} · ${format(shown.salesPkr)} · ${to("nOrders", { n: shown.orders })}` : to("chartHint")}
        </span>
      </figcaption>
      <div dir="ltr" className="grid grid-cols-[auto_1fr] gap-x-2">
        <div className="flex h-44 flex-col justify-between text-end text-[0.7rem] leading-none text-[var(--muted)]">
          <span>{format(top)}</span>
          <span>{format(top / 2)}</span>
          <span>0</span>
        </div>
        <div className="relative h-44 border-b border-[var(--line)]" onMouseLeave={() => setAt(null)}>
          <span className="absolute inset-x-0 top-0 border-t border-[var(--line)]" />
          <span className="absolute inset-x-0 top-1/2 border-t border-[var(--line)]" />
          <div className="absolute inset-0 flex items-end gap-0.5">
            {rows.map((r, i) => (
              <button
                key={r.bucket}
                type="button"
                aria-label={`${r.bucket}: ${format(r.salesPkr)}`}
                onMouseEnter={() => setAt(i)}
                onFocus={() => setAt(i)}
                onClick={() => setAt(i)}
                className="flex h-full min-w-0 flex-1 items-end justify-center outline-none"
              >
                <span
                  className={`block w-full max-w-6 rounded-t-[4px] bg-[var(--teal)] ${at != null && at !== i ? "opacity-40" : ""}`}
                  style={{ height: r.salesPkr ? `max(2px, ${(r.salesPkr / top) * 100}%)` : 0 }}
                />
              </button>
            ))}
          </div>
        </div>
        <span />
        <div className="mt-1 flex justify-between text-[0.7rem] text-[var(--muted)]">
          {rows.filter((_, i) => i % every === 0).map((r) => (
            <span key={r.bucket}>{label(r.bucket)}</span>
          ))}
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-[var(--teal)]">{to("asTable")}</summary>
        <div className="mt-2 max-h-72 overflow-y-auto">
          <Table head={[to("period"), to("orders"), to("sales")]} rows={rows.map((r) => [r.bucket, String(r.orders), format(r.salesPkr)])} />
        </div>
      </details>
    </figure>
  );
}
