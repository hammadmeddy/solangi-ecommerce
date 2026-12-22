"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useSeller } from "@/components/providers/SellerProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { useToast } from "@/components/ui/Toaster";
import { EmptyState, FilterTabs, ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";
import { apiGet } from "@/lib/api-client";
import { MODELS } from "@/lib/marketplace";
import type { SellerOrder } from "@/lib/seller";
import type { SellerSettingsView } from "@/app/api/seller/settings/route";
import { SellerShell } from "./SellerShell";
import { SellerOrderCard } from "./SellerOrderCard";

type Tab = "new" | "open" | "done" | "all";
type Sort = "newest" | "oldest" | "value";

const isOpen = (o: SellerOrder) => o.status === "placed" || o.status === "packed" || (o.status === "shipped" && o.orderStatus !== "delivered");
const isNew = (o: SellerOrder) => o.acceptBy !== null;
export const isOverdue = (o: SellerOrder) => o.acceptBy !== null && new Date(o.acceptBy) < new Date();

export function SellerOrders() {
  const t = useTranslations("Seller");
  return (
    <SellerShell title={t("ordersTitle")} subtitle={t("ordersSub")}>
      <Orders />
    </SellerShell>
  );
}

function Orders() {
  const t = useTranslations("Seller");
  const to = useTranslations("Ops");
  const tc = useTranslations("Customer");
  const tm = useTranslations("Market");
  const { orders, ready, bulkOrders, refresh } = useSeller();
  const { format } = useCurrency();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("open");
  const [q, setQ] = useState("");
  const [model, setModel] = useState("");
  const [step, setStep] = useState("");
  const [payment, setPayment] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Orders may have arrived since the panel was opened; the first tab is the seller's own choice.
  useEffect(() => {
    void refresh();
    void apiGet<{ settings: SellerSettingsView }>("/api/seller/settings")
      .then((d) => setTab(d.settings.prefs.ordersTab))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!ready) return <PremiumLoader variant="panel" label={t("loading")} />;

  const usedModels = MODELS.filter((m) => orders.some((o) => o.lines.some((l) => l.model === m)));
  const words = q.trim().toLowerCase();
  const inTab = (o: SellerOrder) => (tab === "all" ? true : tab === "new" ? isNew(o) : tab === "open" ? isOpen(o) : !isOpen(o));
  const visible = orders
    .filter(
      (o) =>
        inTab(o) &&
        (!words || [o.id, o.buyer, o.phone ?? "", ...o.lines.flatMap((l) => [l.name, l.sku])].some((v) => v.toLowerCase().includes(words))) &&
        (!model || o.lines.some((l) => l.model === model)) &&
        (!step || (step === "overdue" ? isOverdue(o) : step === "cancel_requested" ? o.cancelRequest === "requested" : step === "returned" ? Boolean(o.returnStatus) : (o.orderStatus === "delivered" ? "delivered" : o.status) === step)) &&
        (!payment || (payment === "COD") === (o.payment === "COD")) &&
        (!from || o.placedAt >= from) &&
        (!until || o.placedAt <= until),
    )
    .sort((a, b) =>
      sort === "value" ? b.totalPkr - b.offPkr - (a.totalPkr - a.offPkr) : sort === "oldest" ? a.placedTime.localeCompare(b.placedTime) : b.placedTime.localeCompare(a.placedTime),
    );
  const chosen = visible.filter((o) => picked.includes(o.id));
  const overdue = orders.filter(isOverdue).length;
  const field = `${inputClass} !py-2`;

  async function bulk(action: "accept" | "pack" | "ready") {
    setBusy(true);
    try {
      const problems = await bulkOrders(action, chosen.map((o) => o.id));
      const ok = chosen.length - problems.length;
      if (ok) toast.success(to("bulkDone", { n: ok }));
      if (problems.length) toast.warning(to("bulkProblems", { n: problems.length }), problems.map((p) => `${p.id}: ${p.error}`).join(" · "));
      setPicked([]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {overdue ? (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-[var(--sale)]">{to("overdueAlert", { n: overdue })}</p>
      ) : null}
      <FilterTabs<Tab>
        value={tab}
        onChange={(v) => {
          setTab(v);
          setPicked([]);
        }}
        options={[
          { value: "new", label: to("tabNew"), count: orders.filter(isNew).length },
          { value: "open", label: t("tabOpen"), count: orders.filter(isOpen).length },
          { value: "done", label: t("tabDone") },
          { value: "all", label: t("tabAll") },
        ]}
      />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={to("orderSearch")} aria-label={to("orderSearch")} className={`${field} mb-2 w-full`} />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        {usedModels.length > 1 ? (
          <select aria-label={tm("modelLabel")} value={model} onChange={(e) => setModel(e.target.value)} className={field}>
            <option value="">{tm("allModels")}</option>
            {usedModels.map((m) => (
              <option key={m} value={m}>
                {tm(`model.${m}.short`)}
              </option>
            ))}
          </select>
        ) : null}
        <select aria-label={tm("statusLabel")} value={step} onChange={(e) => setStep(e.target.value)} className={field}>
          <option value="">{tm("allStatuses")}</option>
          {["placed", "packed", "shipped", "delivered", "cancelled"].map((s) => (
            <option key={s} value={s}>
              {tc(`status.${s}`)}
            </option>
          ))}
          <option value="overdue">{to("overdue")}</option>
          <option value="cancel_requested">{to("cancelRequested")}</option>
          <option value="returned">{to("withReturn")}</option>
        </select>
        <select aria-label={to("payment")} value={payment} onChange={(e) => setPayment(e.target.value)} className={field}>
          <option value="">{to("allPayments")}</option>
          <option value="COD">{to("cod")}</option>
          <option value="WALLET">{to("prepaid")}</option>
        </select>
        <select aria-label={to("sort")} value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={field}>
          {(["newest", "oldest", "value"] as const).map((s) => (
            <option key={s} value={s}>
              {to(`sort_${s}`)}
            </option>
          ))}
        </select>
        <label className="grid gap-1 text-xs font-medium">
          {tm("dateFrom")}
          <input type="date" value={from} max={until || undefined} onChange={(e) => setFrom(e.target.value)} className={field} />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          {tm("dateTo")}
          <input type="date" value={until} min={from || undefined} onChange={(e) => setUntil(e.target.value)} className={field} />
        </label>
      </div>
      <p className="mb-3 text-sm text-[var(--muted)]">
        {to("orderSummary", { n: visible.length, amount: format(visible.reduce((n, o) => n + o.totalPkr - o.offPkr, 0)) })} · {to("ordersFlow")}
      </p>
      {chosen.length ? (
        <div className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--teal)] bg-white px-3 py-2 text-sm shadow-sm">
          <strong>{to("picked", { n: chosen.length })}</strong>
          <button type="button" disabled={busy} className={primaryBtn} onClick={() => void bulk("accept")}>
            {to("accept")}
          </button>
          <button type="button" disabled={busy} className={ghostBtn} onClick={() => void bulk("pack")}>
            {t("markPacked")}
          </button>
          <button type="button" disabled={busy} className={ghostBtn} onClick={() => void bulk("ready")}>
            {to("ready")}
          </button>
        </div>
      ) : null}
      {visible.length === 0 ? (
        <EmptyState>{t("ordersEmpty")}</EmptyState>
      ) : (
        <ul className="grid gap-3">
          {visible.slice(0, 100).map((order) => (
            <SellerOrderCard
              key={order.id}
              order={order}
              picked={picked.includes(order.id)}
              onPick={
                order.status === "placed" || order.status === "packed"
                  ? (on) => setPicked((p) => (on ? [...p, order.id] : p.filter((x) => x !== order.id)))
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {visible.length > 100 ? <p className="mt-3 text-sm text-[var(--muted)]">{to("first100")}</p> : null}
    </>
  );
}
