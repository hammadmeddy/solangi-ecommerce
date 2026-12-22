"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useSeller } from "@/components/providers/SellerProvider";
import { SupportCenter } from "@/components/customer/CustomerSupport";
import { inputClass } from "@/components/admin/AdminBits";
import { useApi } from "@/lib/use-api";
import type { SellerSettingsView } from "@/app/api/seller/settings/route";
import { SellerShell } from "./SellerShell";

const FAQS = ["accept", "reject", "ship", "return", "hold", "withdraw", "account", "coupon", "campaign", "rank", "vacation", "listing"] as const;

export function SellerSupport() {
  const to = useTranslations("Ops");
  return (
    <SellerShell title={to("supportTitle")} subtitle={to("supportSub")}>
      <Support />
    </SellerShell>
  );
}

function Support() {
  const to = useTranslations("Ops");
  const { orders } = useSeller();
  const { data } = useApi<{ settings: SellerSettingsView }>("/api/seller/settings");
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase();
  const found = FAQS.filter((k) => !words || `${to(`faq.${k}.q`)} ${to(`faq.${k}.a`)}`.toLowerCase().includes(words));
  return (
    <>
      <section className="mb-8">
        <h2 className="mb-2 font-display text-xl font-semibold">{to("helpTitle")}</h2>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={to("helpSearch")} aria-label={to("helpSearch")} className={`${inputClass} mb-3 w-full`} />
        {found.map((k) => (
          <details key={k} className="border-b border-[var(--line)] py-2.5 text-sm">
            <summary className="cursor-pointer font-semibold">{to(`faq.${k}.q`)}</summary>
            <p className="mt-1 text-[var(--ink-soft)]">{to(`faq.${k}.a`)}</p>
          </details>
        ))}
        {found.length === 0 ? <p className="text-sm text-[var(--muted)]">{to("helpNone")}</p> : null}
      </section>
      <h2 className="mb-2 font-display text-xl font-semibold">{to("askSolangi")}</h2>
      {data?.settings.supportHours ? <p className="mb-3 text-sm text-[var(--muted)]">{to("supportHours", { hours: data.settings.supportHours })}</p> : null}
      <SupportCenter orders={orders} seller />
    </>
  );
}
