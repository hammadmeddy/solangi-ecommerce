"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { useDialog } from "@/components/ui/Dialog";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, FilterTabs, StatusPill, dangerBtn, ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";
import { apiSend } from "@/lib/api-client";
import { readDataUrl } from "@/lib/read-file";
import { useApi } from "@/lib/use-api";
import type { SellerReturn } from "@/lib/seller-returns";
import { SellerShell } from "./SellerShell";

export function SellerReturns() {
  const to = useTranslations("Ops");
  return (
    <SellerShell title={to("returnsTitle")} subtitle={to("returnsSub")}>
      <Returns />
    </SellerShell>
  );
}

function Returns() {
  const to = useTranslations("Ops");
  const { data, failed, reload } = useApi<{ returns: SellerReturn[] }>("/api/seller/returns");
  const [tab, setTab] = useState<"open" | "all">("open");
  if (failed) return <EmptyState>{to("loadFailed")}</EmptyState>;
  if (!data) return <PremiumLoader variant="panel" label={to("loading")} />;
  const open = data.returns.filter((r) => r.status === "requested" || r.status === "approved");
  const rows = tab === "open" ? open : data.returns;
  return (
    <>
      <FilterTabs value={tab} onChange={setTab} options={[{ value: "open", label: to("returnsOpen"), count: open.length }, { value: "all", label: to("all") }]} />
      <p className="mb-4 text-sm text-[var(--muted)]">{to("returnsHow")}</p>
      {rows.length === 0 ? <EmptyState>{to("returnsEmpty")}</EmptyState> : null}
      <ul className="grid gap-3">
        {rows.map((r) => (
          <ReturnCard key={r.id} r={r} onSaved={reload} />
        ))}
      </ul>
    </>
  );
}

function ReturnCard({ r, onSaved }: { r: SellerReturn; onSaved: () => Promise<void> }) {
  const to = useTranslations("Ops");
  const tc = useTranslations("Customer");
  const { format } = useCurrency();
  const toast = useToast();
  const dialog = useDialog();
  const [message, setMessage] = useState(r.message);
  const [photo, setPhoto] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function send(body: object) {
    setBusy(true);
    try {
      await apiSend("PATCH", `/api/seller/returns/${r.id}`, body);
      toast.success(to("saved"));
      await onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : to("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="grid gap-2 rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          <span dir="ltr">{r.order}</span> · {tc(`returnReasons.${r.reason}`)} <StatusPill status={r.status} label={tc(`returnStatus.${r.status}`)} />
        </p>
        <p>
          {to("yourItems")}: <strong>{format(r.valuePkr)}</strong>
        </p>
      </div>
      <p className="text-xs text-[var(--muted)]">
        {r.createdAt.slice(0, 10)} · {r.items.map((i) => `${i.name} × ${i.qty}`).join(" · ")} · {to("wants")}: {to(`wants_${r.wants}`)}
      </p>
      <p className="whitespace-pre-wrap">{r.details}</p>
      {r.imageUrl ? (
        <a href={r.imageUrl} target="_blank" rel="noreferrer" className="w-fit text-xs font-semibold text-[var(--teal)] hover:underline">
          {to("customerPhoto")}
        </a>
      ) : null}
      {r.refundPkr != null && r.status !== "rejected" && r.status !== "replaced" ? (
        <p>
          {to("refund")}: <strong>{format(r.refundPkr)}</strong> {r.status === "refunded" ? `(${to(r.refundMethod === "wallet" ? "toWallet" : "byHand")})` : ""}
        </p>
      ) : null}
      {r.adminNote ? (
        <p>
          <strong>{to("solangiNote")}:</strong> {r.adminNote}
        </p>
      ) : null}
      {r.answer ? (
        <p>
          <strong>{to("yourAnswer")}:</strong> {to(`answer_${r.answer}`)}
          {r.message ? ` · ${r.message}` : ""}
        </p>
      ) : null}
      {r.status === "requested" ? (
        <div className="grid gap-2 border-t border-[var(--line)] pt-3">
          <textarea rows={2} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={to("answerPh")} aria-label={to("answerPh")} className={inputClass} />
          <label className="grid gap-1 text-xs font-medium">
            {to("evidence")}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="text-xs"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return setPhoto(undefined);
                if (file.size > 1_400_000) return toast.error(tc("returnImageTooBig"));
                setPhoto(await readDataUrl(file));
              }}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={primaryBtn} onClick={() => void send({ action: "answer", answer: "accept", message: message.trim(), imageDataUrl: photo })}>
              {to("answer_accept")}
            </button>
            <button type="button" disabled={busy || message.trim().length < 10} className={dangerBtn} onClick={() => void send({ action: "answer", answer: "dispute", message: message.trim(), imageDataUrl: photo })}>
              {to("answer_dispute")}
            </button>
          </div>
        </div>
      ) : null}
      {r.receivedAt ? (
        <p className="text-xs text-[var(--teal)]">
          {to("receivedOn", { date: r.receivedAt.slice(0, 10) })} · {to(`condition_${r.condition}`)}
        </p>
      ) : ["approved", "refunded", "replaced"].includes(r.status) ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
          <span>{to("cameBack")}</span>
          {(["resellable", "damaged"] as const).map((c) => (
            <button
              key={c}
              type="button"
              disabled={busy}
              className={ghostBtn}
              onClick={async () => {
                if (await dialog.confirm(to(`condition_${c}_confirm`))) void send({ action: "received", condition: c });
              }}
            >
              {to(`condition_${c}`)}
            </button>
          ))}
        </div>
      ) : null}
    </li>
  );
}
