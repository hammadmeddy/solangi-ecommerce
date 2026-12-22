"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { apiGet } from "@/lib/api-client";
import { useDialog } from "@/components/ui/Dialog";
import { useAuth } from "@/components/providers/AuthProvider";
import { useSeller } from "@/components/providers/SellerProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { CATEGORIES } from "@/lib/categories";
import { MODELS, isModel } from "@/lib/marketplace";
import { saleActive } from "@/lib/pricing";
import type { SellerListing } from "@/lib/seller";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { useToast } from "@/components/ui/Toaster";
import { EmptyState, StatusPill, ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";
import { BusinessHistory, type HistoryRow } from "./BusinessHistory";
import { autosave, draftFrom, emptyDraft, type ListingDraft } from "./listing-draft";
import { ListingEditor } from "./ListingEditor";
import { ListingImport } from "./ListingImport";
import { SellerShell } from "./SellerShell";
import { useSellerBusiness } from "./useSellerBusiness";

const SORTS = ["newest", "name", "priceLow", "priceHigh", "stockLow", "best", "worst", "views"] as const;
const STATUSES = ["active", "pending", "draft", "rejected", "out", "inactive", "paused", "suspended"] as const;

const sorters: Record<(typeof SORTS)[number], (a: SellerListing, b: SellerListing) => number> = {
  newest: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  name: (a, b) => a.name.localeCompare(b.name),
  priceLow: (a, b) => a.pricePkr - b.pricePkr,
  priceHigh: (a, b) => b.pricePkr - a.pricePkr,
  stockLow: (a, b) => a.stock - b.stock,
  best: (a, b) => b.stats.revenuePkr - a.stats.revenuePkr,
  worst: (a, b) => a.stats.revenuePkr - b.stats.revenuePkr,
  views: (a, b) => b.stats.views - a.stats.views,
};

/** Section D2: every product and service in one list, with search, filters and statistics. */
export function SellerListings() {
  const t = useTranslations("Seller");
  const tl = useTranslations("Listing");
  const tm = useTranslations("Market");
  const { user } = useAuth();
  const { listings, removeListing, setListingVisible, ready, refresh } = useSeller();
  const { data: business } = useSellerBusiness();
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [editing, setEditing] = useState<ListingDraft | null>(null);
  const [importing, setImporting] = useState(false);
  const [q, setQ] = useState("");
  const [model, setModel] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("newest");
  const [history, setHistory] = useState<{ id: string; rows: HistoryRow[] } | null>(null);

  // Opened from the models page: /seller/listings?model=b2b
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("model");
    if (isModel(m)) setModel(m);
  }, []);

  const visible = useMemo(() => {
    const words = q.trim().toLowerCase();
    return listings
      .filter(
        (l) =>
          (!words || l.name.toLowerCase().includes(words) || l.sku.toLowerCase().includes(words)) &&
          (!model || l.model === model || l.offers.some((o) => o.model === model)) &&
          (!category || l.categoryId === category) &&
          (!status || l.status === status),
      )
      .sort(sorters[sort]);
  }, [listings, q, model, category, status, sort]);

  const totals = useMemo(
    () =>
      visible.reduce(
        (s, l) => ({
          views: s.views + l.stats.views,
          orders: s.orders + l.stats.orders,
          units: s.units + l.stats.units,
          revenuePkr: s.revenuePkr + l.stats.revenuePkr,
        }),
        { views: 0, orders: 0, units: 0, revenuePkr: 0 },
      ),
    [visible],
  );

  if (!user || user.role !== "seller") {
    return (
      <SellerShell title={t("listingsTitle")} subtitle={t("listingsSub")}>
        <PremiumLoader variant="panel" label={t("loading")} />
      </SellerShell>
    );
  }

  const live = business?.liveModels ?? [];
  const fail = (err: unknown) => toast.error(err instanceof Error ? err.message : t("saveFailed"));

  function open(draft: ListingDraft) {
    setImporting(false);
    setEditing(draft);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function startNew() {
    const saved = autosave.read(user!.id ?? "");
    // An unsaved edit of a listing that has since been deleted can't be continued.
    if (saved && (!saved.id || listings.some((l) => l.id === saved.id))) {
      const ok = await dialog.confirm({
        title: tl("continueTitle"),
        message: tl("continueBody", { name: saved.name || "—" }),
        confirmLabel: tl("continueYes"),
        cancelLabel: tl("continueNo"),
      });
      if (ok) return open(saved);
      autosave.clear(user!.id ?? "");
    }
    open(emptyDraft(live[0] ?? "b2c"));
  }

  async function showHistory(id: string) {
    if (history?.id === id) return setHistory(null);
    try {
      setHistory({ id, rows: (await apiGet<{ history: HistoryRow[] }>(`/api/seller/listings/${id}`)).history });
    } catch (err) {
      fail(err);
    }
  }

  const link = "text-sm font-semibold text-[var(--teal)] hover:underline";

  return (
    <SellerShell title={t("listingsTitle")} subtitle={t("listingsSub")}>
      {!ready || !business ? (
        <PremiumLoader variant="panel" label={t("loading")} />
      ) : (
        <>
          {editing ? (
            <ListingEditor key={editing.id ?? "new"} initial={editing} models={live} onClose={() => setEditing(null)} />
          ) : (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--teal)]">{t("reviewHint")}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={ghostBtn} disabled={!live.length} onClick={() => setImporting((v) => !v)}>
                  {tl("importTitle")}
                </button>
                <button type="button" className={primaryBtn} disabled={!live.length} onClick={() => void startNew()}>
                  {t("addListing")}
                </button>
              </div>
            </div>
          )}
          {!live.length ? (
            <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm">
              {tl("noModel")}{" "}
              <Link href="/seller/models" className="font-semibold text-[var(--teal)] hover:underline">
                {tm("modelsTitle")}
              </Link>
            </p>
          ) : null}
          {importing && !editing && live.length ? (
            <ListingImport model={live.find((m) => m !== "c2b") ?? "b2c"} onDone={() => void refresh()} onClose={() => setImporting(false)} />
          ) : null}

          <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tl("search")} aria-label={tl("search")} className={inputClass} />
            <select value={model} onChange={(e) => setModel(e.target.value)} aria-label={tm("modelLabel")} className={inputClass}>
              <option value="">{tm("allModels")}</option>
              {MODELS.map((m) => (
                <option key={m} value={m}>
                  {tm(`model.${m}.short`)}
                </option>
              ))}
            </select>
            <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("category")} className={inputClass}>
              <option value="">{tl("allCategories")}</option>
              {CATEGORIES.filter((c) => listings.some((l) => l.categoryId === c.id)).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label={tm("statusLabel")} className={inputClass}>
              <option value="">{tm("allStatuses")}</option>
              {STATUSES.map((s) => {
                const n = listings.filter((l) => l.status === s).length;
                return (
                  <option key={s} value={s}>
                    {t(`listingStatus.${s}`)} ({n})
                  </option>
                );
              })}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={tl("sort")} className={inputClass}>
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {tl(`sortBy.${s}`)}
                </option>
              ))}
            </select>
          </div>
          <p className="mb-4 text-sm text-[var(--muted)]">
            {t("listingsCount", { count: visible.length })} · {tl("totals", { views: totals.views, orders: totals.orders, units: totals.units })} ·{" "}
            <strong>{format(totals.revenuePkr)}</strong>
          </p>

          {!visible.length ? <EmptyState>{listings.length ? tl("noMatch") : tl("none")}</EmptyState> : null}
          <ul className="grid gap-3">
            {visible.map((item) => {
              const sale = saleActive({
                ...item,
                saleStartsAt: item.saleStartsAt ? new Date(item.saleStartsAt) : null,
                saleEndsAt: item.saleEndsAt ? new Date(item.saleEndsAt) : null,
              });
              return (
                <li key={item.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 p-4">
                  <div className="flex gap-3">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.imageUrl} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {item.name}
                        <StatusPill status={item.status} label={t(`listingStatus.${item.status}`)} />
                      </p>
                      <p className="text-sm text-[var(--muted)]">
                        {tm(`model.${item.model}.short`)} · {item.category}
                        {item.kind === "product" ? ` · ${t("stock")}: ${item.stock}` : ""}
                        {item.sku ? ` · SKU ${item.sku}` : ""}
                      </p>
                      <p className="mt-1 font-bold">
                        {format(sale ? item.salePricePkr! : item.pricePkr)}
                        {sale ? <span className="ms-2 text-sm font-normal text-[var(--muted)] line-through">{format(item.pricePkr)}</span> : null}
                      </p>
                      {item.offers.map((o) => (
                        <p key={o.model} className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          <span>
                            {tm(`model.${o.model}.short`)}: {format(o.pricePkr)}
                            {o.minQty ? ` · ${tl("fromQty", { n: o.minQty })}` : ""}
                          </span>
                          <StatusPill status={o.status} label={t(`listingStatus.${o.status}`)} />
                          {o.reviewNote ? <span className="text-[var(--sale)]">{o.reviewNote}</span> : null}
                        </p>
                      ))}
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {tl("stats", { views: item.stats.views, orders: item.stats.orders, units: item.stats.units })} · {format(item.stats.revenuePkr)}
                        {item.stats.views ? ` · ${tl("conversion", { pct: Math.min(100, Math.round((item.stats.orders / item.stats.views) * 100)) })}` : ""}
                      </p>
                      {item.reviewNote && item.status !== "active" ? (
                        <p className="mt-1 text-xs text-[var(--sale)]">
                          {t("adminNote")}: {item.reviewNote}
                        </p>
                      ) : null}
                      {item.status === "paused" ? <p className="mt-1 text-xs text-[var(--muted)]">{tl("pausedHint")}</p> : null}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                    {item.status === "active" ? (
                      <Link href={`/product/${item.id}`} className={link}>
                        {tl("view")}
                      </Link>
                    ) : null}
                    {item.status !== "suspended" ? (
                      <button type="button" className={link} onClick={() => open(draftFrom(item))}>
                        {t("edit")}
                      </button>
                    ) : null}
                    <button type="button" className={link} onClick={() => open(draftFrom(item, true))}>
                      {tl("duplicate")}
                    </button>
                    {["active", "out", "inactive"].includes(item.status) ? (
                      <button type="button" className={link} onClick={() => void setListingVisible(item.id, item.status === "inactive").catch(fail)}>
                        {item.status === "inactive" ? tl("show") : tl("hide")}
                      </button>
                    ) : null}
                    <button type="button" className={link} onClick={() => void showHistory(item.id)}>
                      {tm("history")}
                    </button>
                    <button
                      type="button"
                      className="text-sm font-semibold text-[var(--sale)]"
                      onClick={async () => {
                        const ok = await dialog.confirm({
                          title: t("removeConfirm", { name: item.name }),
                          message: t("removeBody"),
                          confirmLabel: t("removeYes"),
                          tone: "danger",
                        });
                        if (ok) void removeListing(item.id).catch(fail);
                      }}
                    >
                      {t("remove")}
                    </button>
                  </div>
                  {history?.id === item.id ? (
                    history.rows.length ? (
                      <BusinessHistory key={history.id} rows={history.rows} title={tl("statusHistory")} />
                    ) : (
                      <p className="mt-2 text-xs text-[var(--muted)]">{tl("noHistory")}</p>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </SellerShell>
  );
}
