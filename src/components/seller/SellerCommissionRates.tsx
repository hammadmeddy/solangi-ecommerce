"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { apiGet } from "@/lib/api-client";

type Data = { ownRate: number | null; rates: { id: string; name: string; commissionPct: number }[] };

/** What Solangi takes in each category, so sellers can price their listings. */
export function SellerCommissionRates() {
  const t = useTranslations("Seller");
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    apiGet<Data>("/api/seller/commission-rates").then(setData).catch(() => undefined);
  }, []);

  if (!data) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-1 font-display text-lg font-semibold">{t("ratesTitle")}</h2>
      <p className="mb-3 text-sm text-[var(--muted)]">
        {data.ownRate != null ? t("ratesOwn", { pct: data.ownRate }) : t("ratesBody")}
      </p>
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {data.rates.map((r) => (
          <li key={r.id} className="flex justify-between border-b border-[var(--line)] py-1.5 text-sm">
            <span>{r.name}</span>
            <span className="font-semibold">{r.commissionPct}%</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
