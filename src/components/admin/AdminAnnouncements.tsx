"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toaster";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { apiSend } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import { AdminShell } from "./AdminShell";
import { EmptyState, inputClass, primaryBtn } from "./AdminBits";

type Data = {
  sellers: { userId: string; name: string }[];
  customers: number;
  byEmail: number;
  announcements: { id: string; title: string; body: string; audience: string; store: string | null; recipients: number; createdAt: string }[];
};

export function AdminAnnouncements() {
  const to = useTranslations("Ops");
  return (
    <AdminShell title={to("announceTitle")} subtitle={to("announceSub")}>
      <Announcements />
    </AdminShell>
  );
}

function Announcements() {
  const tm = useTranslations("Member");
  const to = useTranslations("Ops");
  const toast = useToast();
  const dialog = useDialog();
  const { data, failed, reload } = useApi<Data>("/api/admin/announcements");
  const [f, setF] = useState({ title: "", body: "", sellerId: "", link: "/" });
  const [busy, setBusy] = useState(false);
  if (failed && !data) return <EmptyState>{to("loadFailed")}</EmptyState>;
  if (!data) return <PremiumLoader variant="panel" label={to("loading")} />;

  async function send(e: FormEvent) {
    e.preventDefault();
    const toCustomers = f.sellerId === "customers";
    const n = toCustomers ? data!.customers : f.sellerId ? 1 : data!.sellers.length;
    if (!(await dialog.confirm(toCustomers ? tm("offerConfirm", { n, mail: data!.byEmail }) : to("announceConfirm", { n })))) return;
    setBusy(true);
    try {
      await apiSend("POST", "/api/admin/announcements", { title: f.title.trim(), body: f.body.trim(), ...(toCustomers ? { audience: "customers", link: f.link } : { sellerId: f.sellerId || null }) });
      toast.success(toCustomers ? tm("offerSent", { n }) : to("announceSent", { n }));
      setF({ ...f, title: "", body: "" });
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : to("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form onSubmit={send} className="mb-8 grid gap-3 rounded-xl border border-[var(--line)] p-4">
        <label className="grid gap-1 text-xs font-medium">
          {to("sendTo")}
          <select value={f.sellerId} onChange={(e) => setF({ ...f, sellerId: e.target.value })} className={inputClass}>
            <option value="">{to("allSellers", { n: data.sellers.length })}</option>
            <option value="customers">{tm("allCustomers", { n: data.customers })}</option>
            {data.sellers.map((s) => (
              <option key={s.userId} value={s.userId}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {f.sellerId === "customers" ? (
          <label className="grid gap-1 text-xs font-medium">
            {tm("offerOpens")}
            <select value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} className={inputClass}>
              <option value="/">{tm("offerShop")}</option>
              <option value="/account/coupons">{tm("offerCoupons")}</option>
              <option value="/account/rewards">{tm("offerCoins")}</option>
            </select>
            <span className="font-normal text-[var(--muted)]">{tm("offerWho", { mail: data.byEmail })}</span>
          </label>
        ) : null}
        <label className="grid gap-1 text-xs font-medium">
          {to("announceHead")}
          <input required minLength={3} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={inputClass} />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          {to("announceBody")}
          <textarea required rows={4} minLength={5} maxLength={1500} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} className={inputClass} />
        </label>
        <button type="submit" disabled={busy} className={`${primaryBtn} w-fit`}>
          {to("send")}
        </button>
      </form>
      {data.announcements.length === 0 ? <EmptyState>{to("noneYet")}</EmptyState> : null}
      <ul className="grid gap-2">
        {data.announcements.map((a) => (
          <li key={a.id} className="rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
            <p className="font-semibold">{a.title}</p>
            <p className="whitespace-pre-wrap">{a.body}</p>
            <p className="text-xs text-[var(--muted)]">
              {a.createdAt.slice(0, 10)} · {a.audience === "customers" ? tm("allCustomers", { n: a.recipients }) : (a.store ?? to("allSellers", { n: a.recipients }))}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
