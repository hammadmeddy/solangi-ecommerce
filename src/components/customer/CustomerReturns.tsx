"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { apiGet } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, StatusPill } from "@/components/admin/AdminBits";
import type { ClientReturn } from "@/lib/returns";
import { useCustomer } from "@/components/providers/CustomerProvider";
import { CustomerShell } from "./CustomerShell";
import { ReturnRequestForm } from "./ReturnRequestForm";

const HOW = ["howReturn1", "howReturn2", "howReturn3", "howReturn4"] as const;

export function CustomerReturns() {
  const t = useTranslations("Customer");
  const { format } = useCurrency();
  const [rows, setRows] = useState<ClientReturn[] | null>(null);
  const [error, setError] = useState("");
  const { orders, refreshOrders } = useCustomer();
  const [returningId, setReturningId] = useState<string | null>(null);
  const eligible = orders.filter((o) => o.canReturn);

  const load = useCallback(() => {
    apiGet<{ returns: ClientReturn[] }>("/api/returns")
      .then((d) => setRows(d.returns))
      .catch(() => setError(t("loadFailed")));
  }, [t]);
  useEffect(() => {
    load();
    void refreshOrders().catch(() => undefined);
  }, [load, refreshOrders]);

  return (
    <CustomerShell title={t("returnsTitle")} subtitle={t("returnsSub")}>
      <section className="mb-6 rounded-xl border border-[var(--line)] bg-[var(--mist)]/40 p-4">
        <h2 className="font-display text-lg font-semibold">{t("howReturnTitle")}</h2>
        <ol className="mt-2 grid gap-1.5 text-sm">
          {HOW.map((k, i) => (
            <li key={k} className="flex gap-2">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--teal)] text-[0.7rem] font-bold text-white">{i + 1}</span>
              <span>{t(k)}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 font-display text-lg font-semibold">{t("canReturnTitle")}</h2>
        {eligible.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">{t("canReturnNone")}</p>
        ) : (
          <ul className="grid gap-3">
            {eligible.map((o) => (
              <li key={o.id} className="rounded-xl border border-[var(--line)] bg-white p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{o.id}</p>
                    <p className="text-xs text-[var(--muted)]">{o.summary}</p>
                    <p className="mt-1 text-xs text-[var(--teal)]">{t("returnUntil", { date: o.returnUntil ?? "" })}</p>
                  </div>
                  {returningId !== o.id ? (
                    <button
                      type="button"
                      onClick={() => setReturningId(o.id)}
                      className="rounded-full bg-[var(--ink)] px-4 py-2 text-xs font-semibold text-[var(--cream)]"
                    >
                      {t("requestReturn")}
                    </button>
                  ) : null}
                </div>
                {returningId === o.id ? (
                  <div className="mt-3">
                    <ReturnRequestForm
                      orderId={o.id}
                      onDone={async () => {
                        setReturningId(null);
                        load();
                        await refreshOrders().catch(() => undefined);
                      }}
                      onCancel={() => setReturningId(null)}
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <h2 className="mb-2 font-display text-lg font-semibold">{t("myReturnsTitle")}</h2>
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
    </CustomerShell>
  );
}
