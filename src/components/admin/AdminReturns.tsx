"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { AdminShell } from "./AdminShell";
import { dangerBtn, EmptyState, FilterTabs, ghostBtn, inputClass, primaryBtn, StatusPill } from "./AdminBits";
import { apiGet, apiSend } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import type { ClientReturn } from "@/lib/returns";

type Filter = "" | "requested" | "approved" | "refunded" | "replaced" | "rejected";

export function AdminReturns() {
  const t = useTranslations("Admin");
  const tc = useTranslations("Customer");
  const to = useTranslations("Ops");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [all, setAll] = useState<ClientReturn[]>([]);
  const [filter, setFilter] = useState<Filter>("requested");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refunds, setRefunds] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await apiGet<{ returns: ClientReturn[] }>("/api/admin/returns");
      setAll(d.returns);
      setError("");
    } catch {
      setError(t("returnsLoadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = filter ? all.filter((r) => r.status === filter) : all;
  const count = (s: string) => all.filter((r) => r.status === s).length;

  async function act(
    r: ClientReturn,
    body: { action: "approve" | "reject" | "refunded" | "replaced"; refundPkr?: number; note?: string; method?: "manual" | "wallet" },
  ) {
    setBusyId(r.id);
    try {
      await apiSend("PATCH", `/api/admin/returns/${r.id}`, body);
      toast.success(t("returnSaved"), t("customerNotified"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("returnSaveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AdminShell title={t("returnsTitle")} subtitle={t("returnsSub")}>
      {error ? <p className="mb-4 text-sm text-[var(--sale)]">{error}</p> : null}
      <FilterTabs<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "requested", label: tc("returnStatus.requested"), count: count("requested") },
          { value: "approved", label: tc("returnStatus.approved"), count: count("approved") },
          { value: "refunded", label: tc("returnStatus.refunded") },
          { value: "replaced", label: tc("returnStatus.replaced") },
          { value: "rejected", label: tc("returnStatus.rejected") },
          { value: "", label: t("filterAll") },
        ]}
      />
      {rows.length === 0 ? (
        <EmptyState>{t("returnsEmpty")}</EmptyState>
      ) : (
        <div className="grid gap-3">
          {rows.map((r) => {
            const busy = busyId === r.id;
            const refundText = refunds[r.id] ?? String(r.refundPkr);
            return (
              <article key={r.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {r.order} · {tc(`returnReasons.${r.reason}`)}
                      <StatusPill status={r.status} label={tc(`returnStatus.${r.status}`)} />
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      {r.createdAt.slice(0, 10)}
                      {r.customer ? ` · ${r.customer.name} · ${r.customer.phone}` : ""}
                      {r.customer?.email ? ` · ${r.customer.email}` : ""}
                    </p>
                    <p className="text-xs text-[var(--muted)]">{r.summary}</p>
                  </div>
                  <p className="text-right text-xs">
                    {t("orderTotal")}: <strong>{format(r.orderTotalPkr)}</strong>
                  </p>
                </div>
                <p className="mt-2 text-xs font-semibold">
                  {to("wants")}: {to(`wants_${r.wants}`)}
                </p>
                <p className="mt-1 whitespace-pre-wrap">{r.details}</p>
                {r.imageUrl ? (
                  <a href={r.imageUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.imageUrl} alt={t("returnPhoto")} className="h-24 w-24 rounded-lg object-cover" />
                  </a>
                ) : null}
                {r.responses.map((x, i) => (
                  <p key={i} className="mt-2 rounded-lg bg-[var(--mist)]/60 px-3 py-2 text-xs">
                    <strong>{x.store}:</strong> {x.answer ? to(`answer_${x.answer}`) : ""} {x.message}
                    {x.imageUrl ? (
                      <a href={x.imageUrl} target="_blank" rel="noreferrer" className="ms-2 font-semibold text-[var(--teal)] hover:underline">
                        {to("evidencePhoto")}
                      </a>
                    ) : null}
                    {x.receivedAt ? ` · ${to("receivedOn", { date: x.receivedAt.slice(0, 10) })} (${to(`condition_${x.condition}`)})` : ""}
                  </p>
                ))}
                {r.status === "refunded" ? (
                  <p className="mt-2 text-xs font-semibold text-[var(--teal)]">
                    {format(r.refundPkr)} · {r.refundMethod === "wallet" ? t("refundedToWallet") : t("refundedByHand")}
                  </p>
                ) : null}
                {r.adminNote ? (
                  <p className="mt-2 text-xs">
                    <strong>{t("note")}:</strong> {r.adminNote}
                  </p>
                ) : null}

                {r.status === "requested" || r.status === "approved" ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {r.status === "requested" ? (
                      <>
                        <label className="inline-flex items-center gap-1.5 text-xs">
                          {t("refundAmount")}
                          <input
                            type="number"
                            min={0}
                            max={r.orderTotalPkr}
                            value={refundText}
                            onChange={(e) => setRefunds({ ...refunds, [r.id]: e.target.value })}
                            className={`${inputClass} !w-28 !py-1.5`}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busy}
                          className={primaryBtn}
                          onClick={async () => {
                            // Cancel now stops the approval (the browser prompt used to approve anyway).
                            const note = await dialog.prompt({ message: t("returnApproveNote"), confirmLabel: t("approve") });
                            if (note === null) return;
                            void act(r, { action: "approve", refundPkr: Math.max(0, Number(refundText) || 0), note: note || undefined });
                          }}
                        >
                          {t("approve")}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          className={primaryBtn}
                          onClick={async () => {
                            if (await dialog.confirm({ message: t("confirmRefundWallet", { amount: format(r.refundPkr), order: r.order }) })) {
                              void act(r, { action: "refunded", method: "wallet" });
                            }
                          }}
                        >
                          {t("refundToWallet", { amount: format(r.refundPkr) })}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className={ghostBtn}
                          onClick={async () => {
                            if (await dialog.confirm({ message: t("confirmRefunded", { amount: format(r.refundPkr), order: r.order }) })) {
                              void act(r, { action: "refunded", method: "manual" });
                            }
                          }}
                        >
                          {t("markRefunded", { amount: format(r.refundPkr) })}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className={ghostBtn}
                          onClick={async () => {
                            if (await dialog.confirm(to("replacedConfirm", { order: r.order }))) void act(r, { action: "replaced" });
                          }}
                        >
                          {to("markReplaced")}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      className={dangerBtn}
                      onClick={async () => {
                        const note = await dialog.prompt({ message: t("returnRejectNote"), tone: "danger", minLength: 1, confirmLabel: t("reject") });
                        if (note) void act(r, { action: "reject", note });
                      }}
                    >
                      {t("reject")}
                    </button>
                    {r.customer ? (
                      <a href={`tel:${r.customer.phone}`} className={ghostBtn}>
                        {t("callCustomer")}
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
      <p className="mt-6 text-xs text-[var(--muted)]">{t("returnsHow")}</p>
    </AdminShell>
  );
}
