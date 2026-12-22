"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { CategoryMedia } from "@/components/media/CategoryIcon";
import type { DemoProduct } from "@/lib/products";

/** Main photo with thumbnails below when the listing has several. */
export function ProductGallery({ product }: { product: DemoProduct }) {
  const t = useTranslations("Catalog");
  const [index, setIndex] = useState(0);
  const images = product.images ?? [];
  return (
    <div>
      <div className="relative min-h-[360px] overflow-hidden rounded-2xl border border-[var(--line)]">
        {product.discountLabel ? (
          <span className="absolute left-4 top-4 z-10 rounded bg-[var(--sale)] px-2.5 py-1 text-xs font-bold text-white">
            {product.discountLabel}
          </span>
        ) : null}
        {index > 0 && images[index] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={images[index]} alt={product.name} className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <CategoryMedia
            categoryId={product.categoryId}
            productId={product.id}
            src={product.imageUrl}
            label={product.name}
            size="lg"
            className="h-full min-h-[360px] w-full"
          />
        )}
      </div>
      {images.length > 1 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {images.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={t("photoN", { n: i + 1 })}
              aria-pressed={i === index}
              className={`h-16 w-16 overflow-hidden rounded-lg border-2 ${i === index ? "border-[var(--teal)]" : "border-[var(--line)]"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** "1–9: Rs 500 · 10+: Rs 450": what each quantity costs. */
export function QuantityPrices({ product, qty }: { product: DemoProduct; qty: number }) {
  const t = useTranslations("Catalog");
  const tm = useTranslations("Market");
  const { format } = useCurrency();
  if (!product.options) return null;
  const rows = product.options
    .flatMap((o) => {
      const steps = [{ from: o.min, pricePkr: o.pricePkr }, ...o.tiers.map((x) => ({ from: x.minQty, pricePkr: x.pricePkr }))];
      return steps.map((s, i) => ({
        model: o.model,
        from: s.from,
        to: steps[i + 1] ? steps[i + 1].from - 1 : o.max,
        pricePkr: Math.min(o.pricePkr, s.pricePkr),
      }));
    })
    .sort((a, b) => a.from - b.from || b.pricePkr - a.pricePkr);
  return (
    <div className="mb-5 max-w-md overflow-hidden rounded-xl border border-[var(--line)] text-sm">
      <p className="bg-[var(--mist)]/60 px-3 py-2 text-xs font-semibold uppercase tracking-wider">{t("qtyPrices")}</p>
      <ul>
        {rows.map((r) => {
          const on = qty >= r.from && (r.to == null || qty <= r.to);
          return (
            <li
              key={`${r.model}-${r.from}`}
              className={`flex items-center justify-between gap-3 border-t border-[var(--line)] px-3 py-2 ${on ? "bg-[var(--teal-soft)] font-semibold" : ""}`}
            >
              <span>
                <span dir="ltr">{r.to == null ? `${r.from}+` : r.from === r.to ? r.from : `${r.from}–${r.to}`}</span>
                {r.model && product.options!.length > 1 ? (
                  <span className="ms-2 text-xs font-normal text-[var(--muted)]">{tm(`model.${r.model}.short`)}</span>
                ) : null}
              </span>
              <span>{t("each", { price: format(r.pricePkr) })}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Brand, specifications, delivery and service information the seller filled in. */
export function ProductSpecs({ product }: { product: DemoProduct }) {
  const t = useTranslations("Listing");
  const tc = useTranslations("Catalog");
  const d = product.details;
  if (!d) return null;
  const service = product.mode === "services";
  const rows: [string, string][] = (
    [
      [t("subcategory"), d.subcategory],
      [t("brand"), d.brand],
      [t("manufacturer"), d.manufacturer],
      [t("modelNumber"), d.modelNumber],
      [t("origin"), d.origin],
      [t("weight"), d.weight],
      [t("dimensions"), d.dimensions],
      ...d.specs.map((s) => [s.name, s.value]),
      [t("deliveryDays"), d.deliveryDays],
      [t("deliveryAreas"), d.deliveryAreas],
      [t("pickup"), !service && d.pickup ? t("pickupYes") : ""],
      ...(service
        ? [
            [t("pricing"), t(`pricingType.${d.pricing}`)],
            [t("duration"), d.duration],
            [t("hours"), d.hours],
            [t("booking"), d.booking],
            [t("terms"), d.terms],
          ]
        : []),
    ] as [string, string][]
  ).filter(([, v]) => v);
  if (!rows.length && !d.videoUrl) return null;
  return (
    <section className="mt-10">
      <h2 className="font-display mb-3 text-2xl font-semibold">{tc("detailsTitle")}</h2>
      <dl className="grid max-w-3xl gap-x-8 sm:grid-cols-2">
        {rows.map(([k, v], i) => (
          <div key={`${k}-${i}`} className="flex justify-between gap-4 border-b border-[var(--line)] py-2 text-sm">
            <dt className="font-semibold">{k}</dt>
            <dd className="whitespace-pre-line text-end text-[var(--muted)]">{v}</dd>
          </div>
        ))}
      </dl>
      {d.videoUrl ? (
        <a
          href={d.videoUrl}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          className="mt-4 inline-flex text-sm font-semibold text-[var(--teal)] hover:underline"
        >
          {tc("watchVideo")} ↗
        </a>
      ) : null}
    </section>
  );
}
