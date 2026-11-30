"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { apiGet, apiPost } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/ui/Toaster";

type Review = { id: string; author: string; rating: number; quote: string; createdAt: string; verified: boolean };
type Data = {
  average: number | null;
  count: number;
  reviews: Review[];
  canReview: boolean;
  mine: { rating: number; quote: string; status: string } | null;
};

function Stars({ value, size = "text-base" }: { value: number; size?: string }) {
  const full = Math.round(value);
  return (
    <span className={`${size} tracking-wider text-[var(--gold)]`} aria-hidden="true">
      {"★".repeat(full)}
      <span className="text-[var(--line)]">{"★".repeat(5 - full)}</span>
    </span>
  );
}

/** Approved reviews, plus a form for customers who have received the product. */
export function ProductReviews({ productId }: { productId: string }) {
  const t = useTranslations("Reviews");
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [rating, setRating] = useState(5);
  const [quote, setQuote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    apiGet<Data>(`/api/products/${encodeURIComponent(productId)}/reviews`)
      .then(setData)
      .catch(() => undefined);
  }, [productId]);

  useEffect(() => {
    load();
  }, [load, user]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiPost(`/api/products/${encodeURIComponent(productId)}/reviews`, { rating, quote: quote.trim() });
      toast.success(t("submitted"), t("submittedDetail"));
      setQuote("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="reviews" className="mt-12 scroll-mt-24 border-t border-[var(--line)] pt-8">
      <div className="mb-5 flex flex-wrap items-baseline gap-3">
        <h2 className="font-display text-2xl font-semibold">{t("title")}</h2>
        {data?.average != null ? (
          <span className="flex items-center gap-2 text-sm text-[var(--muted)]">
            <Stars value={data.average} />
            {t("summary", { average: data.average, count: data.count })}
          </span>
        ) : null}
      </div>

      {data?.canReview ? (
        <form onSubmit={submit} className="mb-6 grid max-w-xl gap-3 rounded-2xl border border-[var(--line)] bg-white/80 p-4">
          <p className="text-sm font-semibold">{t("formTitle")}</p>
          <div className="flex gap-1" role="radiogroup" aria-label={t("ratingLabel")}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={t("starsLabel", { n })}
                onClick={() => setRating(n)}
                className={`text-2xl leading-none ${n <= rating ? "text-[var(--gold)]" : "text-[var(--line)]"}`}
              >
                ★
              </button>
            ))}
          </div>
          <textarea
            required
            minLength={8}
            maxLength={500}
            rows={3}
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            placeholder={t("placeholder")}
            className="rounded-xl border border-[var(--line)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--teal)]"
          />
          {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
          <button
            type="submit"
            disabled={busy}
            className="w-fit rounded-full bg-[var(--ink)] px-5 py-2.5 text-sm font-semibold text-[var(--cream)] disabled:opacity-50"
          >
            {t("submit")}
          </button>
        </form>
      ) : data?.mine ? (
        <p className="mb-6 rounded-xl bg-[var(--mist)]/60 px-4 py-3 text-sm">
          {t(`mine_${data.mine.status}`)}
        </p>
      ) : !user ? (
        <p className="mb-6 text-sm text-[var(--muted)]">
          <Link href="/auth/login" className="font-semibold text-[var(--teal)] hover:underline">
            {t("signIn")}
          </Link>{" "}
          {t("signInSuffix")}
        </p>
      ) : (
        <p className="mb-6 text-sm text-[var(--muted)]">{t("onlyBuyers")}</p>
      )}

      {!data ? null : data.reviews.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">{t("empty")}</p>
      ) : (
        <ul className="grid gap-4">
          {data.reviews.map((r) => (
            <li key={r.id} className="rounded-2xl border border-[var(--line)] bg-white/70 p-4">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
                <Stars value={r.rating} size="text-sm" />
                <strong>{r.author}</strong>
                {r.verified ? (
                  <span className="rounded-full bg-[var(--teal-soft)] px-2 py-0.5 text-[0.65rem] font-bold uppercase text-[var(--teal)]">
                    {t("verified")}
                  </span>
                ) : null}
                <span className="text-xs text-[var(--muted)]">{r.createdAt.slice(0, 10)}</span>
              </div>
              <p className="text-sm">{r.quote}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
