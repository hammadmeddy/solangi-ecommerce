"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { useDialog } from "@/components/ui/Dialog";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, dangerBtn, ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";
import { apiSend } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import type { SellerSettingsView } from "@/app/api/seller/settings/route";
import { SellerShell } from "./SellerShell";

export function SellerSettings() {
  const to = useTranslations("Ops");
  return (
    <SellerShell title={to("settingsTitle")} subtitle={to("settingsSub")}>
      <Settings />
    </SellerShell>
  );
}

const box = "grid gap-3 border-t border-[var(--line)] py-6 first:border-0 first:pt-0";

function Settings() {
  const to = useTranslations("Ops");
  const { data, failed, setData } = useApi<{ settings: SellerSettingsView }>("/api/seller/settings");
  if (failed && !data) return <EmptyState>{to("loadFailed")}</EmptyState>;
  if (!data) return <PremiumLoader variant="panel" label={to("loading")} />;
  return <Form s={data.settings} onSaved={(settings) => setData({ settings })} />;
}

function Form({ s, onSaved }: { s: SellerSettingsView; onSaved: (s: SellerSettingsView) => void }) {
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [note, setNote] = useState(s.vacationNote);
  const [until, setUntil] = useState(s.vacationUntil ? s.vacationUntil.slice(0, 10) : "");
  const [busy, setBusy] = useState(false);

  async function save(body: object) {
    setBusy(true);
    try {
      onSaved((await apiSend<{ settings: SellerSettingsView }>("PUT", "/api/seller/settings", body)).settings);
      toast.success(to("saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : to("failed"));
    } finally {
      setBusy(false);
    }
  }

  const check = (label: string, on: boolean, change: (v: boolean) => object) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" disabled={busy} checked={on} onChange={(e) => void save(change(e.target.checked))} className="mt-1" />
      {label}
    </label>
  );
  const c = s.closing;
  const clear = !c.openOrders && !c.openPayouts && c.moneyPkr <= 0;

  return (
    <>
      <section className={box}>
        <h2 className="font-display text-xl font-semibold">{to("vacationTitle")}</h2>
        <p className="text-sm text-[var(--muted)]">{to("vacationHow")}</p>
        {!s.features.vacation && !s.vacation ? (
          <p className="text-sm">{to("switchedOff")}</p>
        ) : s.vacation ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm">
            <span>
              <strong>{to("vacationOn")}</strong> {s.vacationUntil ? to("vacationBack", { date: s.vacationUntil.slice(0, 10) }) : ""} {s.vacationNote}
            </span>
            <button type="button" disabled={busy} className={primaryBtn} onClick={() => void save({ vacation: false })}>
              {to("vacationEnd")}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid flex-1 gap-1 text-xs font-medium">
              {to("vacationNote")}
              <input value={note} maxLength={180} onChange={(e) => setNote(e.target.value)} placeholder={to("vacationPh")} className={inputClass} />
            </label>
            <label className="grid gap-1 text-xs font-medium">
              {to("vacationUntil")}
              <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={inputClass} />
            </label>
            <button type="button" disabled={busy} className={primaryBtn} onClick={() => void save({ vacation: true, vacationNote: note.trim(), vacationUntil: until ? new Date(`${until}T00:00:00+05:00`).toISOString() : null })}>
              {to("vacationStart")}
            </button>
          </div>
        )}
      </section>

      <section className={box}>
        <h2 className="font-display text-xl font-semibold">{to("privacyTitle")}</h2>
        {check(to("showCity"), s.showCity, (showCity) => ({ showCity }))}
        {check(to("showPhone"), s.showPhone, (showPhone) => ({ showPhone }))}
      </section>

      <section className={box}>
        <h2 className="font-display text-xl font-semibold">{to("emailsTitle")}</h2>
        <p className="text-sm text-[var(--muted)]">{to("emailsHow")}</p>
        {(["emailOrders", "emailMoney", "emailOther"] as const).map((k) => (
          <div key={k}>{check(to(k), s.prefs[k], (v) => ({ prefs: { ...s.prefs, [k]: v } }))}</div>
        ))}
        <label className="flex flex-wrap items-center gap-2 text-sm">
          {to("firstTab")}
          <select value={s.prefs.ordersTab} disabled={busy} onChange={(e) => void save({ prefs: { ...s.prefs, ordersTab: e.target.value } })} className={inputClass}>
            <option value="new">{to("tabNew")}</option>
            <option value="open">{to("inProgress")}</option>
            <option value="all">{to("all")}</option>
          </select>
        </label>
        <p className="text-sm text-[var(--muted)]">{to("timeNote")}</p>
      </section>

      <section className={box}>
        <h2 className="font-display text-xl font-semibold">{to("securityTitle")}</h2>
        <p className="text-sm text-[var(--muted)]">{to("securityHow")}</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/account/settings" className={ghostBtn}>
            {to("securityLink")}
          </Link>
        </div>
      </section>

      <section className={box}>
        <h2 className="font-display text-xl font-semibold">{to("dataTitle")}</h2>
        <p className="text-sm text-[var(--muted)]">{to("dataHow")}</p>
        <div className="flex flex-wrap gap-2">
          <a href="/api/seller/data" className={ghostBtn}>
            {to("dataDownload")}
          </a>
          <Link href="/seller/support" className={ghostBtn}>
            {to("dataFix")}
          </Link>
        </div>
      </section>

      <section className={box}>
        <h2 className="font-display text-xl font-semibold">{to("closeTitle")}</h2>
        <p className="text-sm text-[var(--muted)]">{to("closeHow")}</p>
        {clear ? (
          <button
            type="button"
            disabled={busy}
            className={`${dangerBtn} w-fit`}
            onClick={async () => {
              const why = await dialog.prompt({ message: to("closeAsk"), tone: "danger", minLength: 10, confirmLabel: to("closeSend") });
              if (!why) return;
              try {
                await apiSend("POST", "/api/support", { subject: "Close my store", category: "account", body: why, priority: "medium" });
                toast.success(to("closeSent"));
              } catch (err) {
                toast.error(err instanceof Error ? err.message : to("failed"));
              }
            }}
          >
            {to("closeSend")}
          </button>
        ) : (
          <ul className="grid gap-1 text-sm">
            {c.openOrders ? <li>• {to("closeOrders", { n: c.openOrders })}</li> : null}
            {c.openPayouts ? <li>• {to("closePayouts", { n: c.openPayouts })}</li> : null}
            {c.moneyPkr > 0 ? <li>• {to("closeMoney", { amount: format(c.moneyPkr) })}</li> : null}
          </ul>
        )}
      </section>
    </>
  );
}
