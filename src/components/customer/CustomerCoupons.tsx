"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { TicketPercent } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { apiGet } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import type { CustomerCoupon } from "@/lib/customer-coupons";
import { CustomerShell } from "./CustomerShell";

export function CustomerCoupons() {
  const t = useTranslations("Coupons");
  const tc = useTranslations("Customer");
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  const toast = useToast();
  const [rows, setRows] = useState<CustomerCoupon[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiGet<{ coupons: CustomerCoupon[] }>("/api/coupons")
      .then((d) => setRows(d.coupons))
      .catch(() => setError(tc("loadFailed")));
  }, [tc]);

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(t("copied", { code }));
    } catch {
      toast.info(code);
    }
  }

  return (
    <CustomerShell title={t("title")} subtitle={t("sub")}>
      {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
      {!rows ? (
        error ? null : <PremiumLoader variant="panel" label={tc("loading")} />
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--mist)]/40 px-5 py-6 text-sm">
          <p className="font-medium">{t("none")}</p>
          <p className="mt-1 text-[var(--muted)]">{t("noneHow")}</p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((c) => {
            const off = c.kind === "percent" ? `${c.value}%` : format(c.value);
            const done = c.usesLeft === 0;
            return (
              <li
                key={c.code}
                className={`relative overflow-hidden rounded-2xl border border-dashed p-4 ${
                  done ? "border-[var(--line)] bg-white/50 opacity-60" : "border-[var(--gold)] bg-[var(--cream)]"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--gold)]/15 text-[var(--gold)]">
                    <TicketPercent size={20} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-xl font-semibold">{t("off", { amount: off })}</p>
                    {c.description ? <p className="text-sm">{c.description}</p> : null}
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {[
                        c.store ? to("onlyStore", { store: c.store }) : null,
                        c.minOrderPkr ? t("minOrder", { amount: format(c.minOrderPkr) }) : null,
                        c.maxDiscountPkr ? t("upTo", { amount: format(c.maxDiscountPkr) }) : null,
                        c.expiresAt ? t("until", { date: c.expiresAt.slice(0, 10) }) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <code className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm font-bold tracking-wider" dir="ltr">
                    {c.code}
                  </code>
                  {done ? (
                    <span className="text-xs font-semibold text-[var(--muted)]">{t("used")}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void copy(c.code)}
                      className="rounded-full bg-[var(--ink)] px-4 py-1.5 text-xs font-semibold text-[var(--cream)]"
                    >
                      {t("copy")}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-6 text-sm text-[var(--muted)]">
        {t("how")}{" "}
        <Link href="/cart" className="font-semibold text-[var(--teal)] hover:underline">
          {t("toCart")}
        </Link>
      </p>
    </CustomerShell>
  );
}
