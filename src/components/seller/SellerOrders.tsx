"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/components/providers/AuthProvider";
import { useSeller } from "@/components/providers/SellerProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { useToast } from "@/components/ui/Toaster";
import { EmptyState, FilterTabs, StatusPill } from "@/components/admin/AdminBits";
import { MODELS } from "@/lib/marketplace";
import { SellerShell } from "./SellerShell";

type Tab = "open" | "done" | "all";

export function SellerOrders() {
  const t = useTranslations("Seller");
  const tc = useTranslations("Customer");
  const tm = useTranslations("Market");
  const { user } = useAuth();
  const { orders, ready, advanceOrder } = useSeller();
  const { format } = useCurrency();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("open");
  const [model, setModel] = useState("");
  const [step, setStep] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [shipping, setShipping] = useState<{ id: string; courier: string; trackingNumber: string } | null>(null);

  if (!user || user.role !== "seller") {
    return (
      <SellerShell title={t("ordersTitle")} subtitle={t("ordersSub")}>
        <PremiumLoader variant="panel" label={t("loading")} />
      </SellerShell>
    );
  }

  const isOpen = (s: string) => s === "placed" || s === "packed" || s === "shipped";
  const usedModels = MODELS.filter((m) => orders.some((o) => o.lines.some((l) => l.model === m)));
  const visible = orders.filter(
    (o) =>
      (tab === "all" ? true : tab === "open" ? isOpen(o.orderStatus) : !isOpen(o.orderStatus)) &&
      (!model || o.lines.some((l) => l.model === model)) &&
      (!step || o.status === step) &&
      (!from || o.placedAt >= from) &&
      (!to || o.placedAt <= to),
  );
  const field = "rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm";

  async function move(
    orderId: string,
    status: "packed" | "shipped",
    tracking?: { courier: string; trackingNumber: string },
  ) {
    setBusyId(orderId);
    try {
      await advanceOrder(orderId, status, tracking);
      setShipping(null);
      toast.success(t("orderMoved", { status: tc(`status.${status}`) }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SellerShell title={t("ordersTitle")} subtitle={t("ordersSub")}>
      {!ready ? (
        <PremiumLoader variant="panel" label={t("loading")} />
      ) : (
        <>
          <FilterTabs<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: "open", label: t("tabOpen"), count: orders.filter((o) => isOpen(o.orderStatus)).length },
              { value: "done", label: t("tabDone") },
              { value: "all", label: t("tabAll") },
            ]}
          />
          <div className="mb-4 flex flex-wrap items-end gap-2">
            <select aria-label={tm("modelLabel")} value={model} onChange={(e) => setModel(e.target.value)} className={field}>
              <option value="">{tm("allModels")}</option>
              {usedModels.map((m) => (
                <option key={m} value={m}>
                  {tm(`model.${m}.short`)}
                </option>
              ))}
            </select>
            <select aria-label={tm("statusLabel")} value={step} onChange={(e) => setStep(e.target.value)} className={field}>
              <option value="">{tm("allStatuses")}</option>
              {["placed", "packed", "shipped", "delivered", "cancelled"].map((s) => (
                <option key={s} value={s}>
                  {tc(`status.${s}`)}
                </option>
              ))}
            </select>
            <label className="grid gap-1 text-xs font-medium">
              {tm("dateFrom")}
              <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={field} />
            </label>
            <label className="grid gap-1 text-xs font-medium">
              {tm("dateTo")}
              <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={field} />
            </label>
          </div>
          <p className="mb-4 text-sm text-[var(--muted)]">{t("ordersFlowNote")}</p>
          {visible.length === 0 ? (
            <EmptyState>{t("ordersEmpty")}</EmptyState>
          ) : (
            <ul className="grid gap-3">
              {visible.map((order) => (
                <li key={order.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {order.id}
                        <StatusPill status={order.status} label={tc(`status.${order.status}`)} />
                      </p>
                      <p className="text-sm text-[var(--muted)]">
                        {order.placedAt} · {order.buyer}
                        {order.city ? ` · ${order.city}` : ""}
                      </p>
                      <ul className="mt-2 grid gap-0.5 text-sm">
                        {order.lines.map((line) => (
                          <li key={line.id}>
                            {line.name} × {line.qty} · {format(line.pricePkr * line.qty)}
                            {line.model ? (
                              <span className="ms-1.5 rounded bg-[var(--mist)] px-1.5 py-0.5 text-[0.65rem] font-bold uppercase">{line.model}</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                      {order.address ? (
                        <p className="mt-2 text-xs text-[var(--ink-soft)]">
                          <strong>{t("shipTo")}:</strong> {order.address}
                          {order.phone ? ` · ${order.phone}` : ""}
                        </p>
                      ) : order.status === "placed" ? (
                        <p className="mt-2 text-xs text-[var(--muted)]">{t("addressAfterPack")}</p>
                      ) : null}
                      {order.trackingNumber ? (
                        <p className="mt-1 text-xs text-[var(--teal)]">
                          {tc("trackingLabel")}: {order.courier ? `${order.courier} · ` : ""}
                          {order.trackingNumber}
                        </p>
                      ) : null}
                      {shipping?.id === order.id ? (
                        <form
                          className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void move(order.id, "shipped", {
                              courier: shipping.courier.trim(),
                              trackingNumber: shipping.trackingNumber.trim(),
                            });
                          }}
                        >
                          <input
                            value={shipping.courier}
                            onChange={(e) => setShipping({ ...shipping, courier: e.target.value })}
                            placeholder={t("courierPlaceholder")}
                            aria-label={t("courierLabel")}
                            className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm"
                          />
                          <input
                            value={shipping.trackingNumber}
                            onChange={(e) => setShipping({ ...shipping, trackingNumber: e.target.value })}
                            placeholder={t("trackingPlaceholder")}
                            aria-label={t("trackingLabel")}
                            className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm"
                          />
                          <button
                            type="submit"
                            disabled={busyId === order.id}
                            className="rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cream)] disabled:opacity-50"
                          >
                            {t("confirmShipped")}
                          </button>
                        </form>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{format(order.totalPkr)}</p>
                      <p className="text-xs text-[var(--muted)]">
                        {t("youEarn")} {format(order.totalPkr - order.commissionPkr)}
                      </p>
                      <div className="mt-2 flex justify-end gap-2">
                        {order.status === "placed" ? (
                          <button
                            type="button"
                            disabled={busyId === order.id}
                            onClick={() => void move(order.id, "packed")}
                            className="rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cream)] disabled:opacity-50"
                          >
                            {t("markPacked")}
                          </button>
                        ) : null}
                        {order.status === "packed" ? (
                          <button
                            type="button"
                            disabled={busyId === order.id}
                            onClick={() => setShipping({ id: order.id, courier: "", trackingNumber: "" })}
                            className="rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cream)] disabled:opacity-50"
                          >
                            {t("markShipped")}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </SellerShell>
  );
}
