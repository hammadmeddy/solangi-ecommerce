"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useCart } from "@/components/providers/CartProvider";
import { useCustomer } from "@/components/providers/CustomerProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { AuthButton } from "@/components/auth/AuthField";
import { useToast } from "@/components/ui/Toaster";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { apiGet, apiPost } from "@/lib/api-client";
import { addressText } from "@/lib/customer";
import { useLiveCart } from "./useLiveCart";
import type { CustomerCoupon } from "@/lib/customer-coupons";

type AppliedCoupon = { code: string; discountPkr: number; description: string };

export function CheckoutView() {
  const t = useTranslations("Cart");
  const to = useTranslations("Ops");
  const [note, setNote] = useState("");
  const { user, ready: authReady } = useAuth();
  const { ready, lines, subtotalPkr, placeOrder } = useCart();
  // Refreshes unit prices, so the total here is what the server will charge.
  useLiveCart();
  const { addresses, ready: customerReady } = useCustomer();
  const { format } = useCurrency();
  const toast = useToast();
  const router = useRouter();
  const [addressId, setAddressId] = useState("");
  /** "" = same as delivery */
  const [billingId, setBillingId] = useState("");
  const tm = useTranslations("Member");
  const [error, setError] = useState("");
  const [placing, setPlacing] = useState(false);
  const [couponText, setCouponText] = useState("");
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(null);
  const [couponError, setCouponError] = useState("");
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [walletBalance, setWalletBalance] = useState(0);
  const [useWallet, setUseWallet] = useState(false);
  const [coinInfo, setCoinInfo] = useState<{ balance: number; value: number; maxPct: number } | null>(null);
  const [useCoins, setUseCoins] = useState(false);

  useEffect(() => {
    if (!user) return;
    apiGet<{ coinBalance: number; settings: { coinValuePkr: number; coinMaxRedeemPct: number } }>("/api/rewards")
      .then((d) =>
        setCoinInfo({ balance: d.coinBalance, value: d.settings.coinValuePkr, maxPct: d.settings.coinMaxRedeemPct }),
      )
      .catch(() => undefined);
  }, [user]);

  const [offers, setOffers] = useState<CustomerCoupon[]>([]);
  useEffect(() => {
    if (!user) return;
    apiGet<{ coupons: CustomerCoupon[] }>("/api/coupons")
      .then((d) => setOffers(d.coupons.filter((c) => c.usesLeft > 0)))
      .catch(() => undefined);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    apiGet<{ balancePkr: number }>("/api/wallet")
      .then((d) => setWalletBalance(d.balancePkr))
      .catch(() => undefined);
  }, [user]);

  // A changed basket can change the discount, so ask again.
  const basketKey = lines.map((l) => `${l.productId}:${l.qty}`).join(",");
  useEffect(() => {
    setCoupon(null);
  }, [basketKey]);

  async function applyCoupon(picked?: string) {
    const code = (picked ?? couponText).trim();
    if (picked) setCouponText(picked);
    if (!code) return;
    setCheckingCoupon(true);
    setCouponError("");
    try {
      const res = await apiPost<AppliedCoupon>("/api/coupons/check", {
        code,
        lines: lines.map((l) => ({ productId: l.productId, qty: l.qty })),
      });
      setCoupon({ code: res.code, discountPkr: res.discountPkr, description: res.description });
      setCouponText(res.code);
    } catch (err) {
      setCoupon(null);
      setCouponError(err instanceof Error ? err.message : t("couponInvalid"));
    } finally {
      setCheckingCoupon(false);
    }
  }

  useEffect(() => {
    if (authReady && !user) router.replace("/auth/login");
  }, [authReady, user, router]);

  useEffect(() => {
    if (ready && lines.length === 0) router.replace("/cart");
  }, [ready, lines.length, router]);

  useEffect(() => {
    if (!customerReady) return;
    const def = addresses.find((a) => a.isDefault) ?? addresses.find((a) => a.type !== "billing") ?? addresses[0];
    if (def) setAddressId(def.id);
    setBillingId(addresses.find((a) => a.type === "billing" && a.id !== def?.id)?.id ?? "");
  }, [customerReady, addresses]);

  const selected = useMemo(
    () => addresses.find((a) => a.id === addressId),
    [addresses, addressId],
  );

  // Same order of discounts as the server: coupon, then coins, then wallet.
  const afterCoupon = subtotalPkr - (coupon?.discountPkr ?? 0);
  // Coin value can be fractional (Rs 0.50), so work in paisa like the server.
  const coinPaisa = Math.max(1, Math.round((coinInfo?.value ?? 1) * 100));
  const maxCoins = coinInfo
    ? Math.max(0, Math.min(coinInfo.balance, Math.floor((Math.floor((afterCoupon * coinInfo.maxPct) / 100) * 100) / coinPaisa)))
    : 0;
  const coinValueOff = Math.floor((maxCoins * coinPaisa) / 100);
  const coinsUsable = coinValueOff > 0 ? Math.ceil((coinValueOff * 100) / coinPaisa) : 0;
  const coinDiscount = useCoins ? coinValueOff : 0;
  const totalPkr = afterCoupon - coinDiscount;
  const walletPay = useWallet ? Math.min(walletBalance, totalPkr) : 0;

  if (!authReady || !ready || !user) {
    return (
      <PremiumLoader label={t("loading")} />
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selected) {
      const message = t("needAddress");
      setError(message);
      toast.error(message);
      return;
    }
    const billing = billingId && billingId !== addressId ? addresses.find((a) => a.id === billingId) : undefined;
    setPlacing(true);
    setError("");
    try {
      const order = await placeOrder({
        addressLabel: `${selected.label}: ${addressText(selected)}`.slice(0, 240),
        billingLabel: billing ? addressText(billing).slice(0, 240) : undefined,
        customerName: selected.fullName,
        phone: selected.phone,
        couponCode: coupon?.code,
        useWallet,
        useCoins,
        note: note.trim(),
      });
      router.push(`/checkout/success?order=${order.id}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : t("orderFailed");
      setError(message);
      toast.error(message);
    } finally {
      setPlacing(false);
    }
  }

  return (
    <section className="wrap py-10 md:py-14">
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">
        {t("checkoutEyebrow")}
      </p>
      <h1 className="font-display mb-2 text-[clamp(2rem,4vw,2.75rem)] font-semibold">
        {t("checkoutTitle")}
      </h1>
      <p className="mb-8 max-w-[48ch] text-[var(--muted)]">{t("checkoutSub")}</p>

      <form className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)]" onSubmit={onSubmit}>
        <div className="grid min-w-0 gap-6">
          <fieldset className="rounded-2xl border border-[var(--line)] bg-white/80 p-5">
            <legend className="px-1 font-display text-xl font-semibold">{t("delivery")}</legend>
            {addresses.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--muted)]">
                {t("noAddress")}{" "}
                <Link href="/account/addresses" className="font-semibold text-[var(--teal)] hover:underline">
                  {t("addAddress")}
                </Link>
              </p>
            ) : (
              <div className="mt-3 grid gap-2">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`flex cursor-pointer gap-3 rounded-xl border px-3 py-3 text-sm ${
                      addressId === addr.id
                        ? "border-[var(--ink)] bg-[var(--mist)]/50"
                        : "border-[var(--line)] bg-[var(--cream)]/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="address"
                      checked={addressId === addr.id}
                      onChange={() => setAddressId(addr.id)}
                      className="mt-1"
                    />
                    <span>
                      <strong>{addr.label}</strong>
                      {addr.isDefault ? ` · ${t("default")}` : ""}
                      <br />
                      <span className="text-[var(--muted)]">
                        {addr.fullName}, {addr.line1}
                        {addr.line2 ? `, ${addr.line2}` : ""}, {addr.city}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            {addresses.length > 1 ? (
              <label className="mt-4 grid gap-1 text-xs font-medium">
                {tm("billTo")}
                <select
                  value={billingId === addressId ? "" : billingId}
                  onChange={(e) => setBillingId(e.target.value)}
                  className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--teal)]"
                >
                  <option value="">{tm("billSame")}</option>
                  {addresses
                    .filter((a) => a.id !== addressId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}: {a.fullName}, {a.city}
                      </option>
                    ))}
                </select>
              </label>
            ) : null}
            <label className="mt-4 grid gap-1 text-xs font-medium">
              {to("orderNote")}
              <textarea
                rows={2}
                maxLength={180}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={to("orderNotePh")}
                className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--teal)]"
              />
            </label>
          </fieldset>

          <fieldset className="rounded-2xl border border-[var(--line)] bg-white/80 p-5">
            <legend className="px-1 font-display text-xl font-semibold">{t("payment")}</legend>
            <p className="mt-2 text-sm text-[var(--muted)]">{t("paymentNote")}</p>
            <p className="mt-3 rounded-xl border border-[var(--ink)] bg-[var(--mist)]/50 px-3 py-3 text-sm font-semibold">
              {t("codOnly")}
            </p>
          </fieldset>
        </div>

        <aside className="h-fit min-w-0 rounded-2xl border border-[var(--line)] bg-white/80 p-5 md:p-6">
          <h2 className="font-display mb-4 text-xl font-semibold">{t("summary")}</h2>
          <ul className="mb-4 grid gap-2 text-sm">
            {lines.map((line) => (
              <li key={line.productId} className="flex justify-between gap-3">
                <span className="text-[var(--muted)]">
                  {line.name} × {line.qty}
                </span>
                <span className="font-medium">{format(line.pricePkr * line.qty)}</span>
              </li>
            ))}
          </ul>
          <div className="mb-3 border-t border-[var(--line)] pt-3">
            <label htmlFor="coupon" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              {t("couponLabel")}
            </label>
            <div className="flex gap-2">
              <input
                id="coupon"
                value={couponText}
                onChange={(e) => {
                  setCouponText(e.target.value.toUpperCase());
                  setCouponError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void applyCoupon();
                  }
                }}
                placeholder={t("couponPlaceholder")}
                className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm uppercase outline-none focus:border-[var(--teal)]"
              />
              {coupon ? (
                <button
                  type="button"
                  onClick={() => {
                    setCoupon(null);
                    setCouponText("");
                  }}
                  className="rounded-full border border-[var(--line)] px-3 text-sm font-semibold"
                >
                  {t("couponRemove")}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={checkingCoupon || !couponText.trim()}
                  onClick={() => void applyCoupon()}
                  className="rounded-full bg-[var(--ink)] px-4 text-sm font-semibold text-[var(--cream)] disabled:opacity-50"
                >
                  {t("couponApply")}
                </button>
              )}
            </div>
            {!coupon && offers.length ? (
              <div className="mt-2">
                <p className="mb-1 text-xs text-[var(--muted)]">{t("offersForYou")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {offers.map((o) => (
                    <button
                      key={o.code}
                      type="button"
                      disabled={checkingCoupon}
                      onClick={() => void applyCoupon(o.code)}
                      className="rounded-full border border-dashed border-[var(--gold)] bg-[var(--cream)] px-3 py-1 text-xs font-semibold hover:bg-white disabled:opacity-50"
                    >
                      <span dir="ltr">{o.code}</span> · {o.kind === "percent" ? `${o.value}%` : format(o.value)}
                      {o.minOrderPkr ? ` · ${t("offerMin", { amount: format(o.minOrderPkr) })}` : ""}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {couponError ? <p className="mt-1.5 text-xs text-[var(--sale)]">{couponError}</p> : null}
            {coupon?.description ? (
              <p className="mt-1.5 text-xs text-[var(--teal)]">{coupon.description}</p>
            ) : null}
          </div>
          <div className="mb-1 flex justify-between text-sm">
            <span className="text-[var(--muted)]">{t("subtotal")}</span>
            <span className="font-medium">{format(subtotalPkr)}</span>
          </div>
          {coupon ? (
            <div className="mb-1 flex justify-between text-sm text-[var(--teal)]">
              <span>
                {t("discount")} ({coupon.code})
              </span>
              <span className="font-medium">−{format(coupon.discountPkr)}</span>
            </div>
          ) : null}
          {coinsUsable > 0 ? (
            <label className="mb-1 flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={useCoins}
                onChange={(e) => setUseCoins(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[var(--teal)]"
              />
              <span>
                {t("useCoins", { coins: coinsUsable.toLocaleString(), amount: format(coinValueOff) })}
              </span>
            </label>
          ) : null}
          {coinDiscount ? (
            <div className="mb-1 flex justify-between text-sm text-[var(--teal)]">
              <span>{t("coinDiscount")}</span>
              <span className="font-medium">−{format(coinDiscount)}</span>
            </div>
          ) : null}
          <div className="mb-2 flex justify-between border-t border-[var(--line)] pt-2 text-sm">
            <span className="font-semibold">{t("total")}</span>
            <span className="font-bold">{format(totalPkr)}</span>
          </div>
          {walletBalance > 0 ? (
            <label className="mb-2 flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--mist)]/40 px-3 py-2 text-sm">
              <input
                type="checkbox"
                checked={useWallet}
                onChange={(e) => setUseWallet(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[var(--teal)]"
              />
              <span>
                {t("useWallet", { amount: format(walletBalance) })}
                {useWallet ? (
                  <span className="block text-xs text-[var(--teal)]">
                    {t("walletPays", { amount: format(walletPay) })}
                  </span>
                ) : null}
              </span>
            </label>
          ) : null}
          {useWallet && walletPay > 0 ? (
            <div className="mb-2 flex justify-between text-sm">
              <span className="font-semibold">{t("payOnDelivery")}</span>
              <span className="font-bold">{format(totalPkr - walletPay)}</span>
            </div>
          ) : null}
          <p className="mb-5 text-xs text-[var(--muted)]">{t("codConfirm")}</p>
          {error ? <p className="mb-3 text-sm text-[var(--sale)]">{error}</p> : null}
          <AuthButton type="submit" disabled={placing}>{t("placeOrder")}</AuthButton>
          <Link
            href="/cart"
            className="mt-3 inline-flex w-full justify-center text-sm font-semibold text-[var(--teal)] hover:underline"
          >
            {t("backCart")}
          </Link>
        </aside>
      </form>
    </section>
  );
}
