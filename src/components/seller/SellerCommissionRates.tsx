"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { apiGet } from "@/lib/api-client";
import { FilterTabs } from "@/components/admin/AdminBits";
import type { ModelId } from "@/lib/marketplace";

type Data = {
  ownRate: number | null;
  models: { model: ModelId; rates: { id: string; name: string; commissionPct: number }[] }[];
};

/** What Solangi takes in each category, so sellers can price their listings. */
export function SellerCommissionRates() {
  const t = useTranslations("Seller");
  const tm = useTranslations("Market");
  const [data, setData] = useState<Data | null>(null);
  const [model, setModel] = useState<ModelId | null>(null);

  useEffect(() => {
    apiGet<Data>("/api/seller/commission-rates").then(setData).catch(() => undefined);
  }, []);

  if (!data) return null;
  const shown = data.models.find((m) => m.model === model) ?? data.models[0];
  return (
    <section className="mt-8">
      <h2 className="mb-1 font-display text-lg font-semibold">{t("ratesTitle")}</h2>
      <p className="mb-3 text-sm text-[var(--muted)]">
        {data.ownRate != null ? t("ratesOwn", { pct: data.ownRate }) : t("ratesBody")}
      </p>
      {data.models.length > 1 && data.ownRate == null ? (
        <FilterTabs<ModelId>
          value={shown.model}
          onChange={setModel}
          options={data.models.map((m) => ({ value: m.model, label: tm(`model.${m.model}.short`) }))}
        />
      ) : null}
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {shown.rates.map((r) => (
          <li key={r.id} className="flex justify-between border-b border-[var(--line)] py-1.5 text-sm">
            <span>{r.name}</span>
            <span className="font-semibold">{r.commissionPct}%</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
