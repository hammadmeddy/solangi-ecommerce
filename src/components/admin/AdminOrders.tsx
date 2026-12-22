"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { AdminShell } from "./AdminShell";
import { EmptyState, FilterTabs, StatusPill, inputClass } from "./AdminBits";
import type { PlacedOrder } from "@/lib/cart";
import { ORDER_STATUSES, type OrderStatusValue } from "@/lib/order-status";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { UiDropdown } from "@/components/ui/UiDropdown";
import { useToast } from "@/components/ui/Toaster";
import { apiGet, apiSend } from "@/lib/api-client";
import { OrderHistory } from "@/components/seller/SellerOrderCard";
import type { ClientOrderEvent } from "@/lib/order-events";

type Filter = "" | "open" | "overdue" | "cancel_requested" | OrderStatusValue;

export function AdminOrders() {
  const t = useTranslations("Admin");
  const tc = useTranslations("Customer");
  const tm = useTranslations("Member");
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [orders, setOrders] = useState<PlacedOrder[]>([]);
  const [filter, setFilter] = useState<Filter>("open");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [acceptHours, setAcceptHours] = useState(24);
  const overdue = useCallback(
    (o: PlacedOrder) =>
      o.status === "placed" &&
      Boolean(o.createdAt) &&
      Date.now() - new Date(o.createdAt!).getTime() > acceptHours * 3_600_000 &&
      Boolean(o.lines?.some((l) => l.sellerId && l.itemStatus === "placed" && !l.accepted)),
    [acceptHours],
  );

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ orders: PlacedOrder[]; acceptHours?: number }>("/api/orders");
      if (data.acceptHours) setAcceptHours(data.acceptHours);
      setOrders(data.orders || []);
      setError("");
    } catch {
      setError(t("ordersLoadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === "open" && !["placed", "packed", "shipped"].includes(o.status)) return false;
      if (filter === "overdue") {
        if (!overdue(o)) return false;
      } else if (filter === "cancel_requested") {
        if (o.cancelRequest !== "requested") return false;
      } else if (filter && filter !== "open" && o.status !== filter) return false;
      if (!needle) return true;
      return [o.id, o.customerName, o.phone, o.summary, o.addressLabel]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle));
    });
  }, [orders, filter, q, overdue]);

  const count = (s: string) => orders.filter((o) => o.status === s).length;

  async function updateStatus(order: PlacedOrder, status: OrderStatusValue) {
    if (status === "cancelled") {
      const note = await dialog.prompt({ message: `${t("confirmCancelOrder", { id: order.id })} ${to("cancelReason")}`, tone: "danger", minLength: 3 });
      if (note) await patchOrder(order, { status, note });
      return;
    }
    await patchOrder(order, { status });
  }

  async function patchOrder(
    order: PlacedOrder,
    body: { status?: OrderStatusValue; courier?: string; trackingNumber?: string; note?: string; cancelRequest?: "decline" },
  ) {
    setSavingId(order.id);
    try {
      const data = await apiSend<{ order: PlacedOrder }>(
        "PATCH",
        `/api/orders/${encodeURIComponent(order.id)}`,
        body,
      );
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...data.order } : o)));
      toast.success(t("orderUpdated"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("ordersUpdateFailed"));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <AdminShell title={t("ordersTitle")} subtitle={t("ordersSub")}>
      {error ? <p className="mb-4 text-sm text-[var(--sale)]">{error}</p> : null}
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("ordersSearch")}
        aria-label={t("ordersSearch")}
        className={`${inputClass} mb-3 w-full`}
      />
      <FilterTabs<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "open", label: t("filterOpen"), count: count("placed") + count("packed") + count("shipped") },
          { value: "overdue", label: to("overdue"), count: orders.filter(overdue).length },
          { value: "cancel_requested", label: to("cancelRequested"), count: orders.filter((o) => o.cancelRequest === "requested").length },
          ...ORDER_STATUSES.map((s) => ({ value: s, label: tc(`status.${s}`), count: count(s) })),
          { value: "", label: t("filterAll") },
        ]}
      />

      {visible.length === 0 ? (
        <EmptyState>{t("ordersEmpty")}</EmptyState>
      ) : (
        <div className="grid gap-3">
          {visible.map((order) => {
            const open = openId === order.id;
            return (
              <article key={order.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 p-4">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : order.id)}
                    aria-expanded={open}
                    className="flex items-center gap-2 text-sm font-semibold"
                  >
                    {order.id}
                    <StatusPill status={order.status} label={tc(`status.${order.status}`)} />
                    {overdue(order) ? <StatusPill status="rejected" label={to("overdue")} /> : null}
                  </button>
                  <span className="text-sm font-bold">{format(order.totalPkr)}</span>
                </div>
                <p className="text-xs text-[var(--muted)]">
                  {order.placedAt} · {order.payment} · {t("itemsCount", { n: order.itemCount })}
                  {order.customerName ? ` · ${order.customerName}` : ""}
                  {order.phone ? ` · ${order.phone}` : ""}
                </p>
                <p className="mt-2 text-sm">{order.summary}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">{order.addressLabel}</p>
                {order.billingLabel ? (
                  <p className="text-xs text-[var(--muted)]">
                    {tm("billTo")}: {order.billingLabel}
                  </p>
                ) : null}
                {order.customerNote ? (
                  <p className="mt-1 text-xs">
                    <strong>{to("customerNote")}:</strong> {order.customerNote}
                  </p>
                ) : null}
                {order.cancelRequest === "requested" && order.status !== "cancelled" ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm">
                    <span>
                      <strong>{to("cancelRequested")}:</strong> {order.cancelNote}
                    </span>
                    <button type="button" disabled={savingId === order.id} className="text-xs font-semibold text-[var(--sale)] hover:underline" onClick={() => void updateStatus(order, "cancelled")}>
                      {to("cancelAccept")}
                    </button>
                    <button
                      type="button"
                      disabled={savingId === order.id}
                      className="text-xs font-semibold text-[var(--teal)] hover:underline"
                      onClick={async () => {
                        const note = await dialog.prompt({ message: to("cancelDeclineAsk"), minLength: 2 });
                        if (note) void patchOrder(order, { cancelRequest: "decline", note });
                      }}
                    >
                      {to("cancelDecline")}
                    </button>
                  </div>
                ) : null}

                {open && order.lines?.length ? (
                  <ul className="mt-3 grid gap-1 border-t border-[var(--line)] pt-3 text-xs">
                    {order.lines.map((line) => (
                      <li key={line.id ?? line.name} className="flex flex-wrap justify-between gap-2">
                        <span>
                          {line.name} × {line.qty}
                          {line.sellerId ? "" : ` · ${t("soldBySolangi")}`}
                        </span>
                        <span className="flex items-center gap-2">
                          {line.stage ? <StatusPill status={line.stage} label={to(`stage.${line.stage}`)} /> : null}
                          {line.itemStatus && line.itemStatus !== order.status ? (
                            <StatusPill status={line.itemStatus} label={tc(`status.${line.itemStatus}`)} />
                          ) : null}
                          {format(line.pricePkr * line.qty)}
                        </span>
                        {line.trackingNumber ? (
                          <span className="basis-full text-[var(--teal)]">
                            {tc("trackingLabel")}: {line.courier ? `${line.courier} · ` : ""}
                            {line.trackingNumber}
                          </span>
                        ) : null}
                      </li>
                    ))}
                    {order.discountPkr ? (
                      <li className="flex justify-between gap-2 text-[var(--teal)]">
                        <span>
                          {tc("discountLine")} {order.couponCode ? `(${order.couponCode})` : ""}
                        </span>
                        <span>−{format(order.discountPkr)}</span>
                      </li>
                    ) : null}
                    {order.coinDiscountPkr ? (
                      <li className="flex justify-between gap-2 text-[var(--teal)]">
                        <span>{tc("coinDiscountLine", { coins: order.coinsRedeemed ?? 0 })}</span>
                        <span>−{format(order.coinDiscountPkr)}</span>
                      </li>
                    ) : null}
                    {order.walletPaidPkr ? (
                      <li className="flex justify-between gap-2">
                        <span>{tc("paidFromWallet")}</span>
                        <span>
                          −{format(order.walletPaidPkr)} · {tc("cashOnDelivery")} {format(order.codDuePkr ?? 0)}
                        </span>
                      </li>
                    ) : null}
                    {order.returnStatus ? (
                      <li>
                        {tc("returnStatusLabel")}:{" "}
                        <StatusPill status={order.returnStatus} label={tc(`returnStatus.${order.returnStatus}`)} />
                      </li>
                    ) : null}
                  </ul>
                ) : null}
                {open ? <History id={order.id} key={`${order.id}-${order.updatedAt}`} /> : null}
                {open && order.status !== "cancelled" && order.status !== "placed" ? (
                  <TrackingForm
                    key={order.id}
                    disabled={savingId === order.id}
                    initial={order.lines?.find((l) => l.trackingNumber && !l.sellerId) ?? order.lines?.find((l) => l.trackingNumber)}
                    onSave={(courier, trackingNumber) => void patchOrder(order, { courier, trackingNumber })}
                  />
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  <UiDropdown
                    variant="compact"
                    ariaLabel={t("orderStatus")}
                    label={t("orderStatus")}
                    value={order.status}
                    disabled={savingId === order.id || order.status === "cancelled"}
                    options={ORDER_STATUSES.map((status) => ({
                      value: status,
                      label: tc(`status.${status}`),
                    }))}
                    onChange={(next) => void updateStatus(order, next as OrderStatusValue)}
                  />
                  {savingId === order.id ? (
                    <span className="text-xs text-[var(--muted)]">{t("saving")}</span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}

function History({ id }: { id: string }) {
  const to = useTranslations("Ops");
  const [events, setEvents] = useState<ClientOrderEvent[] | null>(null);
  useEffect(() => {
    void apiGet<{ events?: ClientOrderEvent[] }>(`/api/orders/${encodeURIComponent(id)}`)
      .then((d) => setEvents(d.events ?? []))
      .catch(() => undefined);
  }, [id]);
  return events ? (
    <div className="mt-3 border-t border-[var(--line)] pt-2">
      <p className="text-xs font-semibold">{to("history")}</p>
      <OrderHistory events={events} />
    </div>
  ) : null;
}

function TrackingForm({
  initial,
  disabled,
  onSave,
}: {
  initial?: { courier?: string | null; trackingNumber?: string | null };
  disabled: boolean;
  onSave: (courier: string, trackingNumber: string) => void;
}) {
  const t = useTranslations("Admin");
  const [courier, setCourier] = useState(initial?.courier ?? "");
  const [tracking, setTracking] = useState(initial?.trackingNumber ?? "");
  return (
    <form
      className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(courier.trim(), tracking.trim());
      }}
    >
      <input
        value={courier}
        onChange={(e) => setCourier(e.target.value)}
        placeholder={t("courierPlaceholder")}
        aria-label={t("courier")}
        className={inputClass}
      />
      <input
        value={tracking}
        onChange={(e) => setTracking(e.target.value)}
        placeholder={t("trackingPlaceholder")}
        aria-label={t("trackingNumber")}
        className={inputClass}
      />
      <button
        type="submit"
        disabled={disabled}
        className="rounded-full border border-[var(--line)] px-4 py-2 text-sm font-semibold hover:border-[var(--teal)] disabled:opacity-50"
      >
        {t("saveTracking")}
      </button>
    </form>
  );
}
