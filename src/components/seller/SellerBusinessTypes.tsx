"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { apiSend } from "@/lib/api-client";
import { Link } from "@/i18n/navigation";
import { useDialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toaster";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { StatusPill, dangerBtn, ghostBtn, primaryBtn } from "@/components/admin/AdminBits";
import { SELLER_TYPES, type SellerTypeId } from "@/lib/marketplace";
import type { ClientSellerType, SellerBusiness } from "@/lib/seller-business";
import { BusinessHistory } from "./BusinessHistory";
import { BusinessTypeForm } from "./BusinessTypeForm";
import { SellerShell } from "./SellerShell";
import { useSellerBusiness } from "./useSellerBusiness";

/** Section B: the seller's business types, each with its own information, documents and approval. */
export function SellerBusinessTypes() {
  const t = useTranslations("Market");
  const toast = useToast();
  const dialog = useDialog();
  const { data, setData, failed } = useSellerBusiness();
  const [open, setOpen] = useState<SellerTypeId | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(type: SellerTypeId, action: string, message?: string) {
    setBusy(true);
    try {
      setData(await apiSend<SellerBusiness>("POST", "/api/seller/business", { type, action }));
      if (message) toast.success(message);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function buttons(row: ClientSellerType) {
    const locked = row.status === "pending" || row.status === "under_review";
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={row.status === "approved" ? ghostBtn : primaryBtn} onClick={() => setOpen(open === row.type ? null : row.type)}>
          {open === row.type ? t("close") : locked ? t("viewInfo") : row.status === "approved" ? t("editInfo") : t("continueInfo")}
        </button>
        {row.status === "approved" ? (
          <button
            type="button"
            className={ghostBtn}
            disabled={busy}
            onClick={async () => {
              if (row.active && !(await dialog.confirm({ title: t("deactivateTitle"), message: t("deactivateTypeBody"), confirmLabel: t("deactivate") }))) return;
              void act(row.type, row.active ? "deactivate" : "activate", t("saved"));
            }}
          >
            {row.active ? t("deactivate") : t("activate")}
          </button>
        ) : null}
        {row.removalRequested ? (
          <button type="button" className={ghostBtn} disabled={busy} onClick={() => void act(row.type, "cancel_removal", t("saved"))}>
            {t("cancelRemoval")}
          </button>
        ) : (
          <button
            type="button"
            className={dangerBtn}
            disabled={busy}
            onClick={async () => {
              const ok = await dialog.confirm({ title: t("removalTitle"), message: t("removalBody"), confirmLabel: t("requestRemoval"), tone: "danger" });
              if (ok) void act(row.type, "request_removal", t("removalSent"));
            }}
          >
            {t("requestRemoval")}
          </button>
        )}
      </div>
    );
  }

  return (
    <SellerShell title={t("typesTitle")} subtitle={t("typesSub")}>
      {failed ? <p className="text-sm text-[var(--sale)]">{t("loadFailed")}</p> : null}
      {!data ? (
        failed ? null : <PremiumLoader variant="panel" label={t("loading")} />
      ) : (
        <>
          <ul className="grid gap-3">
            {SELLER_TYPES.map((type) => {
              const row = data.types.find((x) => x.type === type);
              return (
                <li key={type} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 p-4">
                  <h2 className="flex flex-wrap items-center gap-2 font-semibold">
                    {t(`type.${type}.name`)}
                    {row ? <StatusPill status={row.status} label={t(`typeStatus.${row.status}`)} /> : null}
                    {row?.status === "approved" && !row.active ? <StatusPill status="inactive" label={t("switchedOff")} /> : null}
                    {row?.removalRequested ? <StatusPill status="pending" label={t("removalPending")} /> : null}
                  </h2>
                  <p className="mt-1 max-w-[64ch] text-sm text-[var(--muted)]">{t(`type.${type}.body`)}</p>
                  {row?.reviewedAt && row.status === "approved" ? (
                    <p className="mt-1 text-xs text-[var(--muted)]">{t("approvedOn", { date: row.reviewedAt.slice(0, 10) })}</p>
                  ) : null}
                  {row?.adminNote && row.status !== "approved" ? (
                    <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-[var(--sale)]">
                      {t("noteFromSolangi")}: {row.adminNote}
                    </p>
                  ) : null}
                  {row ? (
                    buttons(row)
                  ) : (
                    <button
                      type="button"
                      className={`${ghostBtn} mt-3`}
                      disabled={busy}
                      onClick={async () => {
                        if (await act(type, "add")) setOpen(type);
                      }}
                    >
                      + {t("addType")}
                    </button>
                  )}
                  {row && open === type ? (
                    <BusinessTypeForm key={`${row.id}-${row.status}`} row={row} onChange={setData} onDone={() => setOpen(null)} />
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className="mt-5 text-sm">
            <Link href="/seller/models" className="font-semibold text-[var(--teal)] hover:underline">
              {t("goModels")} →
            </Link>
          </p>
          <BusinessHistory rows={data.history} />
        </>
      )}
    </SellerShell>
  );
}
