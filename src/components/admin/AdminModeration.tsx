"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { AdminShell } from "./AdminShell";
import {
  EmptyState,
  FilterTabs,
  StatusPill,
  dangerBtn,
  primaryBtn,
  toastDecision,
  type EmailOutcome,
} from "./AdminBits";
import { apiGet, apiSend } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import type { ListingDetails } from "@/lib/listing-schema";
import type { PriceTier } from "@/lib/pricing";

type Listing = {
  id: string;
  name: string;
  category: string;
  pricePkr: number;
  stock: number;
  status: string;
  description: string;
  seller: string;
  sellerId: string | null;
  imageUrl?: string;
  reviewNote: string | null;
  updatedAt: string;
  model: string | null;
  minQty: number | null;
  maxQty: number | null;
  salePricePkr: number | null;
  priceTiers: PriceTier[];
  photos: string[];
  sku: string | null;
  condition?: string;
  serviceArea?: string;
  details: ListingDetails | null;
  offers: { id: string; model: string; pricePkr: number; minQty: number | null; maxQty: number | null; priceTiers: PriceTier[]; status: string }[];
};

type Tab = "pending" | "rejected" | "live" | "suspended";
const TAB_STATUS: Record<Tab, string> = { pending: "pending", rejected: "rejected", live: "active", suspended: "suspended" };

/** Review queue for seller listings: approve to publish, or reject with a note. */
export function AdminModeration() {
  const t = useTranslations("Admin");
  const tm = useTranslations("Market");
  const tl = useTranslations("Listing");
  const ts = useTranslations("Seller");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [tab, setTab] = useState<Tab>("pending");
  const [items, setItems] = useState<Listing[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ products: Listing[] }>(`/api/admin/products?status=${TAB_STATUS[tab]}`);
      setItems((data.products || []).filter((p) => p.sellerId));
      setError("");
    } catch {
      setError(t("productsLoadFailed"));
    }
  }, [tab, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(item: Listing, status: "active" | "rejected" | "suspended", reviewNote?: string) {
    setBusyId(item.id);
    try {
      const res = await apiSend<{ email?: EmailOutcome }>("PATCH", `/api/admin/products/${item.id}`, {
        status,
        reviewNote: reviewNote ?? null,
      });
      setItems((prev) => prev.filter((p) => p.id !== item.id));
      toastDecision(toast, t, status === "active" ? t("listingApproved") : status === "suspended" ? tl("suspendedDone") : t("listingRejected"), res.email);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("productsSaveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  async function decideOffer(item: Listing, offerId: string, status: "active" | "rejected", reviewNote?: string) {
    setBusyId(item.id);
    try {
      await apiSend("PATCH", `/api/admin/products/${item.id}`, { offer: { id: offerId, status, reviewNote } });
      toast.success(status === "active" ? t("listingApproved") : t("listingRejected"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("productsSaveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  const tierText = (tiers: PriceTier[]) => tiers.map((x) => `${x.minQty}+: ${format(x.pricePkr)}`).join(", ");
  const facts = (item: Listing): [string, string][] => {
    const d = item.details;
    return (
      [
        [tl("salePrice"), item.salePricePkr ? format(item.salePricePkr) : ""],
        [tl("tiers"), tierText(item.priceTiers)],
        [ts("minQty"), item.minQty ? String(item.minQty) : ""],
        [ts("maxQty"), item.maxQty ? String(item.maxQty) : ""],
        [tl("sku"), item.sku ?? ""],
        [tl("condition"), item.condition ?? ""],
        [tl("serviceArea"), item.serviceArea ?? ""],
        ...(d
          ? [
              ...(["subcategory", "brand", "manufacturer", "modelNumber", "origin", "weight", "dimensions", "deliveryDays", "deliveryAreas", "duration", "hours", "booking", "terms", "videoUrl"] as const).map((k) => [tl(k), d[k]]),
              ...d.specs.map((s) => [s.name, s.value]),
            ]
          : []),
      ] as [string, string][]
    ).filter(([, v]) => v);
  };

  return (
    <AdminShell title={t("moderationTitle")} subtitle={t("moderationSub")}>
      {error ? <p className="mb-4 text-sm text-[var(--sale)]">{error}</p> : null}
      <FilterTabs<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "pending", label: t("statusPending") },
          { value: "rejected", label: t("statusRejected") },
          { value: "live", label: t("statusActive") },
          { value: "suspended", label: t("statusSuspended") },
        ]}
      />
      {items.length === 0 ? (
        <EmptyState>{tab === "pending" ? t("moderationEmpty") : tab === "rejected" ? t("moderationNoRejected") : tl("none")}</EmptyState>
      ) : (
        <div className="grid gap-3">
          {items.map((item) => (
            <article key={item.id} className="flex flex-wrap gap-4 rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 p-4">
              {item.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.imageUrl} alt="" className="h-20 w-20 rounded-lg object-cover" />
              ) : null}
              <div className="min-w-0 flex-1">
                <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {item.name}
                  <StatusPill status={item.status} label={ts(`listingStatus.${item.status}`)} />
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  {item.seller} · {item.model ? `${tm(`model.${item.model}.short`)} · ` : ""}
                  {item.category} · {format(item.pricePkr)} ·{" "}
                  {item.stock < 1_000_000 ? `${t("stock")} ${item.stock} · ` : ""}
                  {item.updatedAt.slice(0, 10)}
                </p>
                <p className="mt-2 max-w-[70ch] text-sm">{item.description}</p>
                {item.photos.length > 1 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {item.photos.slice(1).map((url) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={url} src={url} alt="" className="h-14 w-14 rounded-lg object-cover" />
                    ))}
                  </div>
                ) : null}
                {facts(item).length ? (
                  <dl className="mt-2 grid gap-x-6 text-xs sm:grid-cols-2">
                    {facts(item).map(([k, v], i) => (
                      <div key={`${k}-${i}`} className="border-b border-[var(--line)] py-1">
                        <dt className="inline font-semibold">{k}: </dt>
                        <dd className="inline break-words">{v}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {item.offers.map((o) => (
                  <div key={o.id} className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs">
                    <strong>{tm(`model.${o.model}.short`)}</strong> {format(o.pricePkr)}
                    {o.minQty ? ` · ${tl("fromQty", { n: o.minQty })}` : ""}
                    {o.priceTiers.length ? ` · ${tierText(o.priceTiers)}` : ""}
                    <StatusPill status={o.status} label={ts(`listingStatus.${o.status}`)} />
                    {o.status === "pending" ? (
                      <span className="ms-auto flex gap-3 font-semibold">
                        <button type="button" className="text-[var(--teal)]" disabled={busyId === item.id} onClick={() => void decideOffer(item, o.id, "active")}>
                          {tm("approve")}
                        </button>
                        <button
                          type="button"
                          className="text-[var(--sale)]"
                          disabled={busyId === item.id}
                          onClick={async () => {
                            const note = await dialog.prompt({ message: t("rejectListingPrompt"), tone: "danger", minLength: 1, confirmLabel: t("reject") });
                            if (note) void decideOffer(item, o.id, "rejected", note.slice(0, 180));
                          }}
                        >
                          {t("reject")}
                        </button>
                      </span>
                    ) : null}
                  </div>
                ))}
                {item.reviewNote ? (
                  <p className="mt-1 text-xs text-[var(--sale)]">
                    {t("reason")}: {item.reviewNote}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.status !== "active" && item.status !== "out" ? (
                    <button
                      type="button"
                      className={primaryBtn}
                      disabled={busyId === item.id}
                      onClick={() => void decide(item, "active")}
                    >
                      {t("approvePublish")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={dangerBtn}
                      disabled={busyId === item.id}
                      onClick={async () => {
                        const note = await dialog.prompt({ message: tl("suspendPrompt"), tone: "danger", minLength: 3, confirmLabel: tm("suspend") });
                        if (note) void decide(item, "suspended", note.slice(0, 180));
                      }}
                    >
                      {tm("suspend")}
                    </button>
                  )}
                  {item.status === "pending" ? (
                    <button
                      type="button"
                      className={dangerBtn}
                      disabled={busyId === item.id}
                      onClick={async () => {
                        const note = await dialog.prompt({ message: t("rejectListingPrompt"), tone: "danger", minLength: 1, confirmLabel: t("reject") });
                        if (note) void decide(item, "rejected", note.slice(0, 180));
                      }}
                    >
                      {t("reject")}
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
