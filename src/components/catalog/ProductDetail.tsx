"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useCart } from "@/components/providers/CartProvider";
import { useToast } from "@/components/ui/Toaster";
import { modeLabel } from "@/lib/modes-catalog";
import { productMode, type DemoProduct } from "@/lib/products";
import { ProductReviews } from "./ProductReviews";
import { SellerInfo } from "./SellerInfo";
import { ShareLinks } from "./ShareLinks";
import { WishlistButton } from "./WishlistButton";
import { QtyStepper } from "./QtyStepper";
import { qtyLimits } from "@/lib/qty";
import { qtyProblem, unitPriceFor } from "@/lib/cart-price";
import { ProductGallery, ProductSpecs, QuantityPrices } from "./ProductExtras";

export function ProductDetail({ product }: { product: DemoProduct }) {
  const t = useTranslations("Catalog");
  const tl = useTranslations("Listing");
  const { format } = useCurrency();
  const { addProduct } = useCart();
  const toast = useToast();
  const router = useRouter();
  const [added, setAdded] = useState(false);
  const stars = "★".repeat(product.rating) + "☆".repeat(5 - product.rating);
  const mode = productMode(product);
  const limits = qtyLimits(product);
  const [qty, setQty] = useState(limits.min);
  const isService = mode === "services";
  const modeHref = `/mode/${mode}`;
  // Hourly and daily services are booked for a number of hours or days.
  const per = isService && (product.details?.pricing === "hourly" || product.details?.pricing === "daily") ? product.details.pricing : null;
  const unit = unitPriceFor(product, qty);
  const problem = qtyProblem(product, qty);

  // One view per visit, for the seller's statistics.
  useEffect(() => {
    if (!product.sellerOwned) return;
    try {
      const key = `solangi-viewed-${product.id}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* count it anyway */
    }
    void fetch(`/api/products/${encodeURIComponent(product.id)}/view`, { method: "POST" }).catch(() => undefined);
  }, [product.id, product.sellerOwned]);

  function onAdd() {
    addProduct(product, qty);
    setAdded(true);
    toast.success(t("added"), t("addedDetail"));
    window.setTimeout(() => setAdded(false), 2000);
  }

  return (
    <div className="wrap py-10 md:py-14">
      <nav className="mb-6 text-sm text-[var(--muted)]">
        <Link href="/" className="hover:text-[var(--teal)]">
          {t("home")}
        </Link>
        <span className="mx-2">/</span>
        <Link href={modeHref} className="hover:text-[var(--teal)]">
          {modeLabel(mode)}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-[var(--ink)]">{product.name}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
        <ProductGallery product={product} />

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">
            {product.category}
          </p>
          <h1 className="font-display mb-3 text-[clamp(2rem,4vw,2.75rem)] font-semibold leading-tight">
            {product.name}
          </h1>
          <div className="mb-4 text-[var(--gold)] tracking-wide">{stars}</div>
          <div className="mb-6 flex items-baseline gap-3">
            <span className="text-3xl font-bold">{format(unit)}</span>
            {per ? <span className="text-sm text-[var(--muted)]">{tl(`per.${per}`)}</span> : null}
            {product.oldPricePkr ? (
              <span className="text-lg text-[var(--muted)] line-through">
                {format(product.oldPricePkr)}
              </span>
            ) : null}
          </div>
          {product.sellerOwned ? <SellerInfo productId={product.id} /> : null}
          <p className="mb-6 max-w-[48ch] text-[var(--muted)] leading-relaxed">
            {product.description}
          </p>
          <dl className="mb-8 grid gap-2 text-sm">
            <div className="flex gap-2">
              <dt className="font-semibold text-[var(--ink)]">{t("seller")}:</dt>
              <dd className="text-[var(--muted)]">{product.seller}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-semibold text-[var(--ink)]">{t("availability")}:</dt>
              <dd className="text-[var(--teal)]">{product.stockLabel}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-semibold text-[var(--ink)]">{t("mode")}:</dt>
              <dd className="text-[var(--muted)]">{modeLabel(mode)}</dd>
            </div>
            {product.minQty ? (
              <div className="flex gap-2">
                <dt className="font-semibold text-[var(--ink)]">{t("minQty")}:</dt>
                <dd className="text-[var(--muted)]">{product.minQty}</dd>
              </div>
            ) : null}
            {product.condition ? (
              <div className="flex gap-2">
                <dt className="font-semibold text-[var(--ink)]">{t("condition")}:</dt>
                <dd className="text-[var(--muted)]">{["new", "used", "refurbished"].includes(product.condition) ? tl(`conditionType.${product.condition}`) : product.condition}</dd>
              </div>
            ) : null}
            {product.serviceArea ? (
              <div className="flex gap-2">
                <dt className="font-semibold text-[var(--ink)]">{t("serviceArea")}:</dt>
                <dd className="text-[var(--muted)]">{product.serviceArea}</dd>
              </div>
            ) : null}
          </dl>
          <QuantityPrices product={product} qty={qty} />
          {!isService || per ? (
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold">{per ? tl(`count.${per}`) : t("qtyLabel")}</span>
              <QtyStepper value={qty} min={limits.min} max={limits.max} onChange={setQty} />
              <span className="text-xs text-[var(--muted)]">
                {[
                  limits.min > 1 ? t("qtyMinNote", { n: limits.min }) : null,
                  product.maxQty ? t("qtyMaxNote", { n: product.maxQty }) : null,
                  !isService && typeof product.stock === "number" && product.stock <= 10 ? t("qtyLeft", { n: product.stock }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          ) : null}
          {problem ? (
            <p className="mb-3 text-sm font-medium text-[var(--sale)]">{t("qtyNotAllowed", { allowed: problem })}</p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={Boolean(problem)}
              onClick={onAdd}
              className="inline-flex rounded-full bg-[var(--ink)] px-5 py-3 text-sm font-semibold text-[var(--cream)] hover:bg-[var(--teal)] disabled:opacity-50"
            >
              {added
                ? t("added")
                : isService
                  ? t("bookService")
                  : mode === "wholesale"
                    ? t("addMoq")
                    : t("addToCart")}
            </button>
            <button
              type="button"
              disabled={Boolean(problem)}
              onClick={() => {
                addProduct(product, qty);
                toast.success(t("added"), t("addedDetail"));
                router.push("/checkout");
              }}
              className="inline-flex rounded-full border border-[var(--line)] px-5 py-3 text-sm font-semibold hover:border-[var(--teal)] hover:text-[var(--teal)] disabled:opacity-50"
            >
              {isService ? t("bookNow") : t("buyNow")}
            </button>
            <WishlistButton product={product} variant="pill" />
            <Link
              href={modeHref}
              className="inline-flex rounded-full border border-[var(--line)] px-5 py-3 text-sm font-semibold hover:border-[var(--teal)] hover:text-[var(--teal)]"
            >
              {t("moreInMode")}
            </Link>
          </div>
          <p className="mt-4 text-xs text-[var(--muted)]">
            {isService ? t("serviceNote") : t("cartNote")}
          </p>
          <div className="mt-4">
            <ShareLinks path={`/product/${product.id}`} text={product.name} />
          </div>
        </div>
      </div>
      <ProductSpecs product={product} />
      <ProductReviews productId={product.id} />
    </div>
  );
}
