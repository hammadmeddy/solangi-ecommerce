"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useSeller, type OrderActionBody } from "@/components/providers/SellerProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { useDialog } from "@/components/ui/Dialog";
import { StatusPill, dangerBtn, ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";
import { apiGet } from "@/lib/api-client";
import type { ClientOrderEvent } from "@/lib/order-events";
import type { SellerOrder } from "@/lib/seller";

const small = "!px-3.5 !py-1.5 !text-xs";

export function SellerOrderCard({ order: o, picked, onPick }: { order: SellerOrder; picked: boolean; onPick?: (on: boolean) => void }) {
  const t = useTranslations("Seller");
  const to = useTranslations("Ops");
  const tc = useTranslations("Customer");
  const { orderAction } = useSeller();
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [busy, setBusy] = useState(false);
  const [events, setEvents] = useState<ClientOrderEvent[] | null>(null);
  const [form, setForm] = useState<"pack" | "ship" | "tracking" | null>(null);
  const [fields, setFields] = useState({ parcel: "", courier: "", trackingNumber: "" });
  const [lineIds, setLineIds] = useState<string[]>([]);

  const live = o.lines.filter((l) => l.itemStatus !== "cancelled");
  const closed = o.status === "cancelled" || o.orderStatus === "delivered";
  const status = o.orderStatus === "delivered" ? "delivered" : o.status;
  const overdue = o.acceptBy !== null && new Date(o.acceptBy) < new Date();
  const held = o.stage === "hold";
  // Part of the order only when some lines are ticked.
  const some = lineIds.length && lineIds.length < live.length ? { lineIds } : {};

  async function loadEvents() {
    try {
      setEvents((await apiGet<{ events: ClientOrderEvent[] }>(`/api/seller/orders/${o.id}`)).events);
    } catch {
      toast.error(t("saveFailed"));
    }
  }

  async function act(body: OrderActionBody, done: string) {
    setBusy(true);
    try {
      await orderAction(o.id, body);
      setForm(null);
      setLineIds([]);
      toast.success(done);
      if (events) await loadEvents();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  /** Steps that need a reason or note first. */
  async function ask(action: string, message: string, done: string, danger = false) {
    const note = await dialog.prompt({ message, minLength: danger ? 5 : 2, tone: danger ? "danger" : undefined });
    if (note) await act({ action, note, ...(action === "reject" ? some : {}) }, done);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (form === "pack") void act({ action: "pack", parcel: fields.parcel.trim() || undefined, ...some }, to("saved"));
    else void act({ action: form!, courier: fields.courier.trim(), trackingNumber: fields.trackingNumber.trim(), ...(form === "ship" ? some : {}) }, to("saved"));
  }

  const button = (label: string, onClick: () => void, cls = ghostBtn) => (
    <button type="button" disabled={busy} onClick={onClick} className={`${cls} ${small}`}>
      {label}
    </button>
  );

  return (
    <li className={`rounded-xl border p-4 ${overdue ? "border-[var(--sale)]" : "border-[var(--line)]"} bg-[var(--cream)]/60`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            {onPick ? <input type="checkbox" checked={picked} onChange={(e) => onPick(e.target.checked)} aria-label={to("pickOrder", { id: o.id })} className="h-4 w-4" /> : null}
            <span dir="ltr">{o.id}</span>
            <StatusPill status={status} label={status === "placed" && o.accepted ? to("accepted") : tc(`status.${status}`)} />
            {o.stage && !closed ? <StatusPill status={held || o.stage === "failed" ? "rejected" : "packed"} label={to(`stage.${o.stage}`)} /> : null}
            {o.returnStatus ? <StatusPill status={o.returnStatus} label={`${to("return")}: ${tc(`returnStatus.${o.returnStatus}`)}`} /> : null}
          </p>
          <p className="text-sm text-[var(--muted)]">
            {o.placedAt} · {o.buyer}
            {o.city ? ` · ${o.city}` : ""} · {o.payment === "COD" ? to("cod") : to("prepaid")}
          </p>
          {o.acceptBy ? (
            <p className={`text-xs font-semibold ${overdue ? "text-[var(--sale)]" : "text-amber-800"}`}>
              {overdue ? to("overdueSince", { time: new Date(o.acceptBy).toLocaleString() }) : to("acceptBefore", { time: new Date(o.acceptBy).toLocaleString() })}
            </p>
          ) : null}
        </div>
        <div className="text-end">
          <p className="font-semibold">{format(o.totalPkr - o.offPkr)}</p>
          {o.offPkr ? <p className="text-xs text-[var(--muted)]">{to("afterCoupon", { amount: format(o.offPkr) })}</p> : null}
          <p className="text-xs text-[var(--muted)]">
            {t("youEarn")} {format(o.netPkr)}
          </p>
        </div>
      </div>

      <ul className="mt-3 grid gap-1.5 text-sm">
        {o.lines.map((l) => (
          <li key={l.id} className={`flex items-center gap-2 ${l.itemStatus === "cancelled" ? "text-[var(--muted)] line-through" : ""}`}>
            {live.length > 1 && l.itemStatus !== "cancelled" && !closed ? (
              <input
                type="checkbox"
                aria-label={l.name}
                checked={lineIds.includes(l.id)}
                onChange={(e) => setLineIds((x) => (e.target.checked ? [...x, l.id] : x.filter((i) => i !== l.id)))}
                className="h-4 w-4"
              />
            ) : null}
            {l.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={l.imageUrl} alt="" className="h-9 w-9 rounded-md object-cover" />
            ) : null}
            <span className="min-w-0">
              {l.name} × {l.qty} · {format(l.pricePkr * l.qty)}
              {l.sku ? <span className="ms-1.5 text-xs text-[var(--muted)]">{l.sku}</span> : null}
              {l.model ? <span className="ms-1.5 rounded bg-[var(--mist)] px-1.5 py-0.5 text-[0.65rem] font-bold uppercase">{l.model}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      {live.length > 1 && !closed ? <p className="mt-1 text-xs text-[var(--muted)]">{to("partHint")}</p> : null}

      {o.customerNote ? (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm">
          <strong>{to("customerNote")}:</strong> {o.customerNote}
        </p>
      ) : null}
      {o.address ? (
        <p className="mt-2 text-xs text-[var(--ink-soft)]">
          <strong>{t("shipTo")}:</strong> {o.address}
          {o.phone ? <span dir="ltr"> · {o.phone}</span> : ""}
        </p>
      ) : !closed ? (
        <p className="mt-2 text-xs text-[var(--muted)]">{to("addressAfterAccept")}</p>
      ) : null}
      {o.trackingNumber || o.parcel ? (
        <p className="mt-1 text-xs text-[var(--teal)]">
          {[o.trackingNumber ? `${tc("trackingLabel")}: ${[o.courier, o.trackingNumber].filter(Boolean).join(" · ")}` : "", o.parcel ? `${to("parcel")}: ${o.parcel}` : ""].filter(Boolean).join(" · ")}
        </p>
      ) : null}

      {o.cancelRequest === "requested" && !closed ? (
        <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm">
          <p>
            <strong>{to("cancelRequested")}:</strong> {o.cancelNote}
          </p>
          {o.canAnswerCancel ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {button(to("cancelAccept"), async () => {
                if (await dialog.confirm({ message: to("cancelAcceptConfirm", { id: o.id }), tone: "danger" })) void act({ action: "cancel_accept" }, to("saved"));
              }, dangerBtn)}
              {button(to("cancelDecline"), () => void ask("cancel_decline", to("cancelDeclineAsk"), to("saved")))}
            </div>
          ) : (
            <p className="text-xs text-[var(--muted)]">{to("cancelBySolangi")}</p>
          )}
        </div>
      ) : null}

      {form ? (
        <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2">
          {form === "pack" ? (
            <label className="grid flex-1 gap-1 text-xs font-medium">
              {to("parcelLabel")}
              <input value={fields.parcel} maxLength={120} placeholder={to("parcelPh")} onChange={(e) => setFields({ ...fields, parcel: e.target.value })} className={inputClass} />
            </label>
          ) : (
            <>
              <label className="grid flex-1 gap-1 text-xs font-medium">
                {t("courierLabel")}
                <input value={fields.courier} maxLength={60} placeholder={t("courierPlaceholder")} onChange={(e) => setFields({ ...fields, courier: e.target.value })} className={inputClass} />
              </label>
              <label className="grid flex-1 gap-1 text-xs font-medium">
                {t("trackingLabel")}
                <input value={fields.trackingNumber} maxLength={80} required={form === "tracking"} placeholder={t("trackingPlaceholder")} onChange={(e) => setFields({ ...fields, trackingNumber: e.target.value })} className={inputClass} />
              </label>
            </>
          )}
          <button type="submit" disabled={busy} className={primaryBtn}>
            {form === "pack" ? t("markPacked") : form === "ship" ? t("confirmShipped") : to("save")}
          </button>
          <button type="button" className={ghostBtn} onClick={() => setForm(null)}>
            {to("back")}
          </button>
        </form>
      ) : !closed ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {o.status === "placed" && !o.accepted ? button(to("accept"), () => void act({ action: "accept", ...some }, to("acceptedDone")), primaryBtn) : null}
          {o.accepted && !held && live.some((l) => l.itemStatus === "placed") ? button(t("markPacked"), () => setForm("pack"), primaryBtn) : null}
          {held ? button(to("resume"), () => void act({ action: "resume" }, to("saved")), primaryBtn) : null}
          {!held && live.some((l) => l.itemStatus === "packed") ? button(t("markShipped"), () => setForm("ship"), primaryBtn) : null}
          {!held && o.status === "packed" && o.stage === "" ? button(to("ready"), () => void act({ action: "ready" }, to("saved"))) : null}
          {o.status === "shipped" ? (
            <>
              {o.stage !== "in_transit" ? button(to("stage.in_transit"), () => void act({ action: "in_transit" }, to("saved"))) : null}
              {o.stage !== "out_for_delivery" ? button(to("stage.out_for_delivery"), () => void act({ action: "out_for_delivery" }, to("saved"))) : null}
              {button(to("stage.failed"), () => void ask("failed", to("failedAsk"), to("saved")))}
              {button(to("editTracking"), () => {
                setFields({ parcel: "", courier: o.courier ?? "", trackingNumber: o.trackingNumber ?? "" });
                setForm("tracking");
              })}
            </>
          ) : null}
          {o.accepted && !held && o.status !== "shipped" ? button(to("hold"), () => void ask("hold", to("holdAsk"), to("saved"))) : null}
          {live.some((l) => l.itemStatus === "placed" || l.itemStatus === "packed")
            ? button(o.accepted ? to("cancelItems") : to("reject"), () => void ask("reject", to("rejectAsk"), to("rejectedDone"), true), dangerBtn)
            : null}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--line)] pt-2 text-xs font-semibold text-[var(--teal)]">
        <button type="button" className="hover:underline" onClick={() => (events ? setEvents(null) : void loadEvents())}>
          {events ? to("hideHistory") : to("history")}
        </button>
        <button type="button" className="hover:underline" onClick={() => void ask("note", to("noteAsk"), to("saved"))}>
          {to("addNote")}
        </button>
        {o.address
          ? (["invoice", "slip", "label"] as const).map((type) => (
              <a key={type} href={`/api/seller/orders/${o.id}/document?type=${type}`} target="_blank" rel="noreferrer" className="hover:underline">
                {to(type)}
              </a>
            ))
          : null}
        {o.returnStatus ? (
          <Link href="/seller/returns" className="hover:underline">
            {to("seeReturn")}
          </Link>
        ) : null}
      </div>
      {events ? <OrderHistory events={events} /> : null}
    </li>
  );
}

/** Who did what and when. Also used on the admin's order page. */
export function OrderHistory({ events }: { events: ClientOrderEvent[] }) {
  const to = useTranslations("Ops");
  return (
    <ol className="mt-2 grid gap-1 text-xs">
      {events.length === 0 ? <li className="text-[var(--muted)]">{to("noHistory")}</li> : null}
      {events.map((e) => (
        <li key={e.id}>
          <span className="text-[var(--muted)]">{new Date(e.at).toLocaleString()}</span> · <strong>{to(`event.${e.action}`)}</strong> · {to(`actor.${e.actorRole}`)}
          {e.note ? `: ${e.note}` : ""}
        </li>
      ))}
    </ol>
  );
}
