"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useCustomer } from "@/components/providers/CustomerProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { useToast } from "@/components/ui/Toaster";
import { StatusPill } from "@/components/admin/AdminBits";
import { CustomerShell } from "./CustomerShell";
import { isOrderStatus } from "@/lib/order-status";
import { ReturnRequestForm } from "./ReturnRequestForm";

const STEPS = ["placed", "packed", "shipped", "delivered"] as const;
/** Tabs from the client's spec: pending, processing, shipped, delivered, cancelled. */
const TABS = ["all", "placed", "packed", "shipped", "delivered", "cancelled"] as const;
type Tab = (typeof TABS)[number];

export function CustomerOrders() {
  const t = useTranslations("Customer");
  const to = useTranslations("Ops");
  const tm = useTranslations("Member");
  const { user } = useAuth();
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const { orders, ready, refreshOrders, cancelOrder, askCancel } = useCustomer();
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [returningId, setReturningId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: orders.length };
    for (const o of orders) c[o.status] = (c[o.status] ?? 0) + 1;
    return c;
  }, [orders]);
  const shown = tab === "all" ? orders : orders.filter((o) => o.status === tab);

  // Pick up status changes made by sellers/admin since the provider loaded.
  useEffect(() => {
    void refreshOrders().catch(() => undefined);
  }, [refreshOrders]);

  if (!user) return null;

  async function onCancel(orderId: string) {
    const ok = await dialog.confirm({
      title: t("cancelTitle", { id: orderId }),
      message: t("cancelBody"),
      confirmLabel: t("cancelYes"),
      cancelLabel: t("cancelKeep"),
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(orderId);
    try {
      await cancelOrder(orderId);
      toast.success(t("cancelled"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  async function onAsk(orderId: string) {
    const note = await dialog.prompt({ message: to("askCancelWhy"), minLength: 5, tone: "danger", confirmLabel: to("askCancelSend") });
    if (!note) return;
    setBusyId(orderId);
    try {
      await askCancel(orderId, note);
      toast.success(to("askCancelDone"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <CustomerShell title={t("ordersTitle")} subtitle={t("ordersSub")}>
      {!ready ? (
        <PremiumLoader variant="panel" label={t("loading")} />
      ) : orders.length === 0 ? (
        <p className="rounded-xl border border-[var(--line)] bg-[var(--mist)]/40 px-4 py-8 text-[var(--muted)]">
          {t("ordersEmpty")}
        </p>
      ) : (
        <>
          <div role="tablist" aria-label={t("ordersFilter")} className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {TABS.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  tab === k
                    ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--cream)]"
                    : "border-[var(--line)] bg-white text-[var(--ink-soft)] hover:bg-[var(--mist)]"
                }`}
              >
                {t(`ordersTab.${k}`)} <span className="opacity-70">{counts[k] ?? 0}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="rounded-xl border border-[var(--line)] bg-[var(--mist)]/40 px-4 py-6 text-sm text-[var(--muted)]">
              {t("ordersTabEmpty")}
            </p>
          ) : null}
          <ul className="grid gap-3">
            {shown.map((order) => {
              const open = openId === order.id;
              const stepIndex = STEPS.indexOf(order.status as (typeof STEPS)[number]);
              return (
                <li key={order.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <button
                      type="button"
                      className="min-w-0 text-left"
                      onClick={() => setOpenId(open ? null : order.id)}
                      aria-expanded={open}
                    >
                      <p className="font-semibold">{order.id}</p>
                      <p className="text-sm text-[var(--muted)]">
                        {order.placedAt} · {order.itemCount} {t("items")} · {order.payment}
                      </p>
                      <p className="mt-1 text-sm">{order.summary}</p>
                      {order.coinsAwarded ? (
                        <p className="mt-1 text-xs font-semibold text-[var(--gold)]">
                          {t("coinsEarnedShort", { coins: order.coinsAwarded })}
                        </p>
                      ) : order.coinsExpected ? (
                        <p className="mt-1 text-xs font-semibold text-[var(--gold)]">
                          {t("coinsExpectedShort", { coins: order.coinsExpected })}
                        </p>
                      ) : null}
                      {order.canReturn ? (
                        <p className="mt-1 text-xs font-semibold text-[var(--teal)]">{t("returnOpenShort", { date: order.returnUntil ?? "" })}</p>
                      ) : null}
                    </button>
                    <div className="text-right">
                      <p className="font-semibold">{format(order.totalPkr)}</p>
                      <p className="mt-1">
                        <StatusPill
                          status={order.status}
                          label={isOrderStatus(order.status) ? t(`status.${order.status}`) : order.status}
                        />
                      </p>
                      {order.canAskCancel ? (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void onAsk(order.id)}
                          className="mt-2 text-xs font-semibold text-[var(--sale)] hover:underline disabled:opacity-50"
                        >
                          {to("askCancel")}
                        </button>
                      ) : null}
                      {order.canCancel ? (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void onCancel(order.id)}
                          className="mt-2 text-xs font-semibold text-[var(--sale)] hover:underline disabled:opacity-50"
                        >
                          {t("cancelOrder")}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {open ? (
                    <div className="mt-4 grid gap-4 border-t border-[var(--line)] pt-4 text-sm">
                      {order.status !== "cancelled" ? (
                        <ol className="grid grid-cols-4 gap-2 text-center text-[0.7rem] font-semibold uppercase tracking-wide">
                          {STEPS.map((step, i) => (
                            <li key={step} className="grid gap-1.5">
                              <span
                                className={`h-1.5 rounded-full ${
                                  i <= stepIndex ? "bg-[var(--teal)]" : "bg-[var(--line)]"
                                }`}
                              />
                              <span className={i <= stepIndex ? "text-[var(--teal)]" : "text-[var(--muted)]"}>
                                {t(`status.${step}`)}
                              </span>
                            </li>
                          ))}
                        </ol>
                      ) : null}
                      {order.lines?.length ? (
                        <ul className="grid gap-2">
                          {order.lines.map((line) => (
                            <li key={line.id ?? line.name} className="grid gap-0.5">
                              <span className="flex justify-between gap-2">
                                <span>
                                  {line.name} × {line.qty}
                                </span>
                                <span>{format(line.pricePkr * line.qty)}</span>
                              </span>
                              {line.itemStatus === "cancelled" && order.status !== "cancelled" ? (
                                <span className="text-xs font-semibold text-[var(--sale)]">{t("status.cancelled")}</span>
                              ) : line.stage ? (
                                <span className="text-xs font-semibold text-[var(--teal)]">{to(`stage.${line.stage}`)}</span>
                              ) : line.accepted && line.itemStatus === "placed" ? (
                                <span className="text-xs font-semibold text-[var(--teal)]">{to("acceptedByShop")}</span>
                              ) : null}
                              {line.trackingNumber ? (
                                <span className="text-xs text-[var(--teal)]">
                                  {t("trackingLabel")}: {line.courier ? `${line.courier} · ` : ""}
                                  <strong>{line.trackingNumber}</strong>
                                </span>
                              ) : null}
                              {order.status === "delivered" && line.productId ? (
                                <Link
                                  href={`/product/${line.productId}#reviews`}
                                  className="w-fit text-xs font-semibold text-[var(--teal)] hover:underline"
                                >
                                  {t("writeReview")}
                                </Link>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {order.discountPkr ? (
                        <p className="flex justify-between text-[var(--teal)]">
                          <span>
                            {t("discountLine")} {order.couponCode ? `(${order.couponCode})` : ""}
                          </span>
                          <span>−{format(order.discountPkr)}</span>
                        </p>
                      ) : null}
                      {order.coinDiscountPkr ? (
                        <p className="flex justify-between text-[var(--teal)]">
                          <span>{t("coinDiscountLine", { coins: order.coinsRedeemed ?? 0 })}</span>
                          <span>−{format(order.coinDiscountPkr)}</span>
                        </p>
                      ) : null}
                      {order.coinsAwarded ? (
                        <p className="text-xs font-semibold text-[var(--gold)]">
                          {t("coinsEarnedLine", { coins: order.coinsAwarded })}
                        </p>
                      ) : order.coinsExpected ? (
                        <p className="text-xs font-semibold text-[var(--gold)]">
                          {t("coinsExpectedLine", { coins: order.coinsExpected })}
                        </p>
                      ) : null}
                      {order.walletPaidPkr ? (
                        <p className="flex justify-between">
                          <span>{t("paidFromWallet")}</span>
                          <span>−{format(order.walletPaidPkr)}</span>
                        </p>
                      ) : null}
                      {order.walletPaidPkr && order.codDuePkr ? (
                        <p className="flex justify-between font-semibold">
                          <span>{t("cashOnDelivery")}</span>
                          <span>{format(order.codDuePkr)}</span>
                        </p>
                      ) : null}
                      {order.returnStatus ? (
                        <p className="text-sm">
                          {t("returnStatusLabel")}:{" "}
                          <StatusPill status={order.returnStatus} label={t(`returnStatus.${order.returnStatus}`)} />{" "}
                          <Link href="/account/returns" className="text-xs font-semibold text-[var(--teal)] hover:underline">
                            {t("viewReturns")}
                          </Link>
                        </p>
                      ) : order.canReturn ? (
                        returningId === order.id ? (
                          <ReturnRequestForm
                            orderId={order.id}
                            onDone={async () => {
                              setReturningId(null);
                              await refreshOrders().catch(() => undefined);
                            }}
                            onCancel={() => setReturningId(null)}
                          />
                        ) : (
                          <p className="text-xs text-[var(--muted)]">
                            <button
                              type="button"
                              onClick={() => setReturningId(order.id)}
                              className="font-semibold text-[var(--teal)] hover:underline"
                            >
                              {t("requestReturn")}
                            </button>{" "}
                            · {t("returnUntil", { date: order.returnUntil ?? "" })}
                          </p>
                        )
                      ) : order.status === "placed" || order.status === "packed" || order.status === "shipped" ? (
                        <p className="text-xs text-[var(--muted)]">{t("returnAfterDelivery")}</p>
                      ) : order.status === "delivered" ? (
                        <p className="text-xs text-[var(--muted)]">{t("returnWindowOver")}</p>
                      ) : null}
                      {order.cancelRequest && order.status !== "cancelled" ? (
                        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs">{to(order.cancelRequest === "requested" ? "askCancelWaiting" : "askCancelDeclined")}</p>
                      ) : null}
                      {order.customerNote ? (
                        <p className="text-xs">
                          <strong>{to("yourNote")}:</strong> {order.customerNote}
                        </p>
                      ) : null}
                      <Link
                        href={`/account/support?order=${order.id}`}
                        className="w-fit text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] hover:underline"
                      >
                        {t("helpWithOrder")}
                      </Link>
                      <p className="text-xs text-[var(--muted)]">
                        <strong>{t("deliverTo")}:</strong> {order.addressLabel}
                        {order.billingLabel ? <span className="block"><strong>{tm("billTo")}:</strong> {order.billingLabel}</span> : null}
                      </p>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <Link
            href="/cart"
            className="mt-6 inline-flex text-sm font-semibold text-[var(--teal)] hover:underline"
          >
            {t("goCart")} →
          </Link>
        </>
      )}
    </CustomerShell>
  );
}
