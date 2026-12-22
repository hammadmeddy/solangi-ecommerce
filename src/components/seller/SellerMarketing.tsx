"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { useSeller } from "@/components/providers/SellerProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { useDialog } from "@/components/ui/Dialog";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, FilterTabs, StatCard, StatusPill, ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";
import { ShareLinks } from "@/components/catalog/ShareLinks";
import { apiSend } from "@/lib/api-client";
import { readDataUrl } from "@/lib/read-file";
import { useApi } from "@/lib/use-api";
import type { CampaignRow } from "@/lib/campaigns";
import type { ClientCoupon } from "@/lib/coupon-admin";
import { SellerShell } from "./SellerShell";

type SellerCoupon = ClientCoupon & { suspended: boolean; orders: number; salesPkr: number; costPkr: number };
type Data = { features: Record<string, boolean>; campaigns: CampaignRow[]; coupons: SellerCoupon[] };
const KINDS = ["discount", "flash", "featured", "banner"] as const;
type Kind = (typeof KINDS)[number];
/** Dates in the form are the seller's own local time. */
const iso = (local: string) => new Date(local).toISOString();
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export const PILL: Record<string, string> = { running: "active", scheduled: "packed", pending: "pending", rejected: "rejected", suspended: "suspended", ended: "closed" };

export function SellerMarketing() {
  const to = useTranslations("Ops");
  return (
    <SellerShell title={to("marketingTitle")} subtitle={to("marketingSub")}>
      <Marketing />
    </SellerShell>
  );
}

function Marketing() {
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  const { listings } = useSeller();
  const toast = useToast();
  const dialog = useDialog();
  const { data, failed, reload } = useApi<Data>("/api/seller/campaigns");
  const [tab, setTab] = useState<"campaigns" | "coupons" | "share">("campaigns");
  const [share, setShare] = useState("");
  if (failed && !data) return <EmptyState>{to("loadFailed")}</EmptyState>;
  if (!data) return <PremiumLoader variant="panel" label={to("loading")} />;
  const live = listings.filter((l) => l.status === "active" || l.status === "out");
  const sum = (f: (c: CampaignRow) => number, only = data.campaigns) => only.reduce((n, c) => n + f(c), 0);
  const priced = data.campaigns.filter((c) => c.kind === "discount" || c.kind === "flash");

  async function run(work: () => Promise<unknown>, done: string) {
    try {
      await work();
      toast.success(done);
      await reload();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : to("failed"));
      return false;
    }
  }

  return (
    <>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={to("runningNow")} value={data.campaigns.filter((c) => c.status === "running").length + data.coupons.filter((c) => c.active && !c.suspended).length} />
        <StatCard label={to("clicks")} value={sum((c) => c.clicks)} />
        <StatCard label={to("promoSales")} value={format(sum((c) => c.salesPkr, priced) + data.coupons.reduce((n, c) => n + c.salesPkr, 0))} />
        <StatCard label={to("promoCost")} value={format(sum((c) => c.costPkr) + data.coupons.reduce((n, c) => n + c.costPkr, 0))} hint={to("promoCostHint")} />
      </div>
      <FilterTabs value={tab} onChange={setTab} options={(["campaigns", "coupons", "share"] as const).map((v) => ({ value: v, label: to(`marketing_${v}`) }))} />

      {tab === "campaigns" ? (
        <>
          {!data.features.campaigns ? (
            <EmptyState>{to("switchedOff")}</EmptyState>
          ) : live.length ? (
            <CampaignForm onSave={(body) => run(() => apiSend("POST", "/api/seller/campaigns", body), to("campaignSaved"))} />
          ) : (
            <EmptyState>{to("needProduct")}</EmptyState>
          )}
          <ul className="mt-5 grid gap-3">
            {data.campaigns.map((c) => (
              <CampaignItem key={c.id} c={c}>
                {["running", "scheduled", "pending"].includes(c.status) ? (
                  <button
                    type="button"
                    className={`${ghostBtn} !px-3.5 !py-1.5 !text-xs`}
                    onClick={async () => {
                      if (await dialog.confirm({ message: to("endConfirm", { name: c.name }), tone: "danger" })) void run(() => apiSend("DELETE", `/api/seller/campaigns/${c.id}`), to("saved"));
                    }}
                  >
                    {to("endNow")}
                  </button>
                ) : null}
                {c.status === "running" && c.productIds[0] ? <ShareLinks path={`/product/${c.productIds[0]}?c=${c.id}`} text={c.name} /> : null}
              </CampaignItem>
            ))}
          </ul>
        </>
      ) : null}

      {tab === "coupons" ? (
        <>
          {data.features.coupons ? <CouponForm onSave={(body) => run(() => apiSend("POST", "/api/seller/coupons", body), to("couponSaved"))} /> : <EmptyState>{to("switchedOff")}</EmptyState>}
          <ul className="mt-5 grid gap-2">
            {data.coupons.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold">
                    <span dir="ltr">{c.code}</span> · {c.kind === "percent" ? `${c.value}%` : format(c.value)}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {[
                      c.minOrderPkr ? to("minOrderLine", { amount: format(c.minOrderPkr) }) : "",
                      c.expiresAt ? to("endsOn", { date: c.expiresAt.slice(0, 10) }) : "",
                      to("usedLine", { n: c.orders, limit: c.usageLimit ?? "∞" }),
                      to("broughtIn", { sales: format(c.salesPkr), cost: format(c.costPkr) }),
                    ].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {c.suspended ? (
                  <StatusPill status="suspended" label={to("campaign.suspended")} />
                ) : (
                  <button type="button" className={`${ghostBtn} !px-3.5 !py-1.5 !text-xs`} onClick={() => void run(() => apiSend("PATCH", `/api/seller/coupons/${c.id}`, { active: !c.active }), to("saved"))}>
                    {c.active ? to("switchOff") : to("switchOn")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {tab === "share" ? (
        live.length ? (
          <div className="grid gap-3">
            <p className="text-sm text-[var(--muted)]">{to("shareHow")}</p>
            <select value={share || live[0].id} onChange={(e) => setShare(e.target.value)} aria-label={to("product")} className={inputClass}>
              {live.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <ShareLinks path={`/product/${share || live[0].id}`} text={live.find((l) => l.id === share)?.name ?? live[0].name} />
          </div>
        ) : (
          <EmptyState>{to("needProduct")}</EmptyState>
        )
      ) : null}
    </>
  );
}

/** One campaign with its results. The admin page uses it too, with its own buttons. */
export function CampaignItem({ c, showStore, children }: { c: CampaignRow; showStore?: boolean; children?: React.ReactNode }) {
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  return (
    <li className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 p-4 text-sm">
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        {c.name} <StatusPill status={PILL[c.status] ?? c.status} label={to(`campaign.${c.status}`)} />
      </p>
      <p className="text-xs text-[var(--muted)]">
        {showStore ? `${c.store} · ` : ""}
        {to(`kind.${c.kind}`)}
        {c.percent ? ` · ${c.percent}%` : ""} · {to("nProducts", { n: c.productIds.length })} · {new Date(c.startsAt).toLocaleString()} – {new Date(c.endsAt).toLocaleString()}
        {c.unitLimit ? ` · ${to("limitLine", { sold: c.units, limit: c.unitLimit })}` : ""}
      </p>
      {c.bannerUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.bannerUrl} alt={c.name} className="mt-2 max-h-28 rounded-lg object-cover" />
      ) : null}
      <p className="mt-1 text-xs">{to("results", { clicks: c.clicks, orders: c.orders, units: c.units, sales: format(c.salesPkr) })}{c.costPkr ? ` · ${to("discountGiven", { amount: format(c.costPkr) })}` : ""}</p>
      {c.note ? <p className="mt-1 text-xs text-[var(--sale)]">{c.note}</p> : null}
      {children ? <div className="mt-2 flex flex-wrap items-center gap-2">{children}</div> : null}
    </li>
  );
}

function CampaignForm({ onSave }: { onSave: (body: object) => Promise<boolean> }) {
  const to = useTranslations("Ops");
  const { listings } = useSeller();
  const toast = useToast();
  const live = listings.filter((l) => l.status === "active" || l.status === "out");
  const categories = [...new Map(live.map((l) => [l.categoryId, l.category])).entries()];
  const blank = () => ({ kind: "discount" as Kind, name: "", percent: "10", startsAt: local(new Date()), endsAt: local(new Date(Date.now() + 2 * 86_400_000)), unitLimit: "", categoryId: "", productIds: [] as string[], banner: "" });
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const priced = f.kind === "discount" || f.kind === "flash";
  const set = (more: Partial<ReturnType<typeof blank>>) => setF((x) => ({ ...x, ...more }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.categoryId && !f.productIds.length) return toast.error(to("pickProducts"));
    setBusy(true);
    const ok = await onSave({
      kind: f.kind,
      name: f.name.trim(),
      startsAt: iso(f.startsAt),
      endsAt: iso(f.endsAt),
      ...(priced ? { percent: Number(f.percent), unitLimit: f.unitLimit ? Number(f.unitLimit) : null } : {}),
      ...(f.categoryId ? { categoryId: f.categoryId } : { productIds: f.productIds }),
      ...(f.kind === "banner" ? { bannerDataUrl: f.banner || undefined } : {}),
    });
    setBusy(false);
    if (ok) setF(blank());
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-[var(--line)] p-4 sm:grid-cols-2">
      <h2 className="font-semibold sm:col-span-2">{to("newCampaign")}</h2>
      <label className="grid gap-1 text-xs font-medium">
        {to("campaignKind")}
        <select value={f.kind} onChange={(e) => set({ kind: e.target.value as Kind })} className={inputClass}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {to(`kind.${k}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs font-medium">
        {to("campaignName")}
        <input required minLength={3} maxLength={80} value={f.name} onChange={(e) => set({ name: e.target.value })} className={inputClass} />
      </label>
      <p className="text-xs text-[var(--muted)] sm:col-span-2">{to(`kindHow.${f.kind}`)}</p>
      {priced ? (
        <>
          <label className="grid gap-1 text-xs font-medium">
            {to("percentOff")}
            <input type="number" required min={5} max={80} value={f.percent} onChange={(e) => set({ percent: e.target.value })} className={inputClass} />
          </label>
          <label className="grid gap-1 text-xs font-medium">
            {to("unitLimit")}
            <input type="number" min={1} value={f.unitLimit} placeholder={to("noLimit")} onChange={(e) => set({ unitLimit: e.target.value })} className={inputClass} />
          </label>
        </>
      ) : null}
      <label className="grid gap-1 text-xs font-medium">
        {to("starts")}
        <input type="datetime-local" required value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value })} className={inputClass} />
      </label>
      <label className="grid gap-1 text-xs font-medium">
        {to("ends")}
        <input type="datetime-local" required min={f.startsAt} value={f.endsAt} onChange={(e) => set({ endsAt: e.target.value })} className={inputClass} />
      </label>
      {f.kind === "banner" ? (
        <label className="grid gap-1 text-xs font-medium sm:col-span-2">
          {to("bannerPicture")}
          <input
            type="file"
            required
            accept="image/jpeg,image/png,image/webp"
            className="text-xs"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return set({ banner: "" });
              if (file.size > 1_400_000) {
                e.target.value = "";
                return toast.error(to("pictureTooBig"));
              }
              set({ banner: await readDataUrl(file) });
            }}
          />
        </label>
      ) : null}
      <fieldset className="grid gap-2 sm:col-span-2">
        <legend className="mb-1 text-xs font-medium">{to("whichProducts")}</legend>
        {categories.length > 1 ? (
          <select value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })} aria-label={to("whichProducts")} className={inputClass}>
            <option value="">{to("chosenBelow")}</option>
            {categories.map(([id, name]) => (
              <option key={id} value={id}>
                {to("allIn", { category: name })}
              </option>
            ))}
          </select>
        ) : null}
        {!f.categoryId ? (
          <div className="grid max-h-52 gap-1 overflow-y-auto rounded-xl border border-[var(--line)] bg-white p-3 text-sm">
            {live.map((l) => (
              <label key={l.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={f.productIds.includes(l.id)}
                  onChange={(e) => set({ productIds: e.target.checked ? [...f.productIds, l.id] : f.productIds.filter((x) => x !== l.id) })}
                />
                {l.name}
              </label>
            ))}
          </div>
        ) : null}
      </fieldset>
      <button type="submit" disabled={busy} className={`${primaryBtn} w-fit`}>
        {priced ? to("startCampaign") : to("askPlace")}
      </button>
    </form>
  );
}

function CouponForm({ onSave }: { onSave: (body: object) => Promise<boolean> }) {
  const to = useTranslations("Ops");
  const blank = { code: "", kind: "percent", value: "10", minOrderPkr: "0", maxDiscountPkr: "", usageLimit: "", perUserLimit: "1", startsAt: "", expiresAt: "", showToCustomers: true };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const field = (key: "code" | "value" | "minOrderPkr" | "maxDiscountPkr" | "usageLimit" | "perUserLimit" | "startsAt" | "expiresAt", more: object) => (
    <label className="grid gap-1 text-xs font-medium">
      {to(`coupon.${key}`)}
      <input value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} className={inputClass} {...more} />
    </label>
  );
  return (
    <form
      className="grid gap-3 rounded-xl border border-[var(--line)] p-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await onSave({
          code: f.code,
          kind: f.kind,
          value: Number(f.value),
          minOrderPkr: Number(f.minOrderPkr) || 0,
          maxDiscountPkr: f.kind === "percent" && f.maxDiscountPkr ? Number(f.maxDiscountPkr) : null,
          usageLimit: f.usageLimit ? Number(f.usageLimit) : null,
          perUserLimit: Number(f.perUserLimit) || 1,
          startsAt: f.startsAt ? iso(f.startsAt) : null,
          expiresAt: f.expiresAt ? iso(f.expiresAt) : null,
          showToCustomers: f.showToCustomers,
        });
        setBusy(false);
        if (ok) setF(blank);
      }}
    >
      <h2 className="font-semibold sm:col-span-2">{to("newCoupon")}</h2>
      <p className="text-xs text-[var(--muted)] sm:col-span-2">{to("couponHow")}</p>
      {field("code", { required: true, minLength: 3, maxLength: 30, dir: "ltr", placeholder: "EID10" })}
      <label className="grid gap-1 text-xs font-medium">
        {to("coupon.kind")}
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={inputClass}>
          <option value="percent">{to("coupon.percent")}</option>
          <option value="fixed">{to("coupon.fixed")}</option>
        </select>
      </label>
      {field("value", { type: "number", required: true, min: 1, max: f.kind === "percent" ? 90 : undefined })}
      {field("minOrderPkr", { type: "number", min: 0 })}
      {f.kind === "percent" ? field("maxDiscountPkr", { type: "number", min: 1, placeholder: to("noLimit") }) : null}
      {field("usageLimit", { type: "number", min: 1, placeholder: to("noLimit") })}
      {field("perUserLimit", { type: "number", min: 1 })}
      {field("startsAt", { type: "datetime-local" })}
      {field("expiresAt", { type: "datetime-local" })}
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={f.showToCustomers} onChange={(e) => setF({ ...f, showToCustomers: e.target.checked })} />
        {to("coupon.show")}
      </label>
      <button type="submit" disabled={busy} className={`${primaryBtn} w-fit`}>
        {to("newCoupon")}
      </button>
    </form>
  );
}
