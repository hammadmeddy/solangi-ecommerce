"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { apiGet } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, StatusPill } from "@/components/admin/AdminBits";
import type { ClientReturn } from "@/lib/returns";
import { CustomerShell } from "./CustomerShell";

export function CustomerReturns() {
  const t = useTranslations("Customer");
  const { format } = useCurrency();
  const [rows, setRows] = useState<ClientReturn[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiGet<{ returns: ClientReturn[] }>("/api/returns")
      .then((d) => setRows(d.returns))
      .catch(() => setError(t("loadFailed")));
  }, [t]);

  return (
    <CustomerShell title={t("returnsTitle")} subtitle={t("returnsSub")}>
      {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
      {!rows ? (
        error ? null : <PremiumLoader variant="panel" label={t("loading")} />
      ) : rows.length === 0 ? (
        <EmptyState>
          {t("returnsEmpty")}{" "}
          <Link href="/account/orders" className="font-semibold text-[var(--teal)] hover:underline">
            {t("navOrders")}
          </Link>
        </EmptyState>
      ) : (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {r.order} · {t(`returnReasons.${r.reason}`)}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {r.createdAt.slice(0, 10)} · {r.summary}
                  </p>
                </div>
                <StatusPill status={r.status} label={t(`returnStatus.${r.status}`)} />
              </div>
              <p className="mt-2">{r.details}</p>
              {r.status === "approved" || r.status === "refunded" ? (
                <p className="mt-2 font-semibold text-[var(--teal)]">
                  {t(r.status === "refunded" ? "refundedAmount" : "refundAmount")}: {format(r.refundPkr)}
                  {r.status === "refunded" && r.refundMethod === "wallet" ? ` · ${t("toWallet")}` : ""}
                </p>
              ) : null}
              {r.adminNote ? (
                <p className="mt-2 rounded-lg bg-[var(--mist)]/60 px-3 py-2 text-xs">
                  <strong>{t("noteFromSolangi")}:</strong> {r.adminNote}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-xs text-[var(--muted)]">{t("returnsHow")}</p>
    </CustomerShell>
  );
}
