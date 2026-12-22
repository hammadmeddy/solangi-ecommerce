"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useApi } from "@/lib/use-api";

type Info = {
  seller: { verified: boolean; city: string | null; phone: string | null; rank: string | null; away: { note: string; until: string | null } | null } | null;
  saleEndsAt: string | null;
};

/** What the seller shares, whether they are away, and how long a running sale lasts. */
export function SellerInfo({ productId }: { productId: string }) {
  const to = useTranslations("Ops");
  const { data } = useApi<Info>(`/api/products/${encodeURIComponent(productId)}/seller`);
  const [now, setNow] = useState(() => Date.now());
  const ends = data?.saleEndsAt ? new Date(data.saleEndsAt).getTime() : 0;
  useEffect(() => {
    if (!ends) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [ends]);

  // Counts a visit from a campaign link or banner, once per browser session.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("c");
    if (!id) return;
    try {
      const key = `solangi-campaign-${id}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* count it anyway */
    }
    void fetch(`/api/campaigns/${encodeURIComponent(id)}/click`, { method: "POST" }).catch(() => undefined);
  }, []);

  const s = data?.seller;
  const left = Math.max(0, Math.floor((ends - now) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    <>
      {left > 0 ? (
        <p className="mb-4 w-fit rounded-lg bg-[var(--sale)]/10 px-3 py-1.5 text-sm font-semibold text-[var(--sale)]">
          {to("saleEnds")}{" "}
          <span dir="ltr" className="tabular-nums">
            {left >= 86_400 ? `${Math.floor(left / 86_400)}d ` : ""}
            {two(Math.floor((left % 86_400) / 3600))}:{two(Math.floor((left % 3600) / 60))}:{two(left % 60)}
          </span>
        </p>
      ) : null}
      {s?.away ? (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm">
          <strong>{to("sellerAway")}</strong> {s.away.until ? to("vacationBack", { date: s.away.until.slice(0, 10) }) : ""} {s.away.note}
        </p>
      ) : null}
      {s && (s.verified || s.rank || s.city || s.phone) ? (
        <p className="mb-6 text-sm text-[var(--muted)]">
          {[s.verified ? `✓ ${to("verifiedSeller")}` : "", s.rank ?? "", s.city ?? ""].filter(Boolean).join(" · ")}
          {s.phone ? (
            <>
              {" · "}
              <a href={`tel:${s.phone}`} dir="ltr" className="font-semibold text-[var(--teal)] hover:underline">
                {s.phone}
              </a>
            </>
          ) : null}
        </p>
      ) : null}
    </>
  );
}
