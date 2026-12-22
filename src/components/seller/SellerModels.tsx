"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { apiSend } from "@/lib/api-client";
import { Link } from "@/i18n/navigation";
import { useDialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toaster";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { StatusPill, ghostBtn, primaryBtn } from "@/components/admin/AdminBits";
import { useSeller } from "@/components/providers/SellerProvider";
import { MODELS, MODEL_TYPES, type ModelId } from "@/lib/marketplace";
import type { SellerBusiness } from "@/lib/seller-business";
import { BusinessHistory } from "./BusinessHistory";
import { SellerCommissionRates } from "./SellerCommissionRates";
import { SellerShell } from "./SellerShell";
import { useSellerBusiness } from "./useSellerBusiness";

/** Section C: the five marketplace models, each with its own approval, listings and orders. */
export function SellerModels() {
  const t = useTranslations("Market");
  const toast = useToast();
  const dialog = useDialog();
  const { listings, orders, refresh } = useSeller();
  const { data, setData, failed } = useSellerBusiness();
  const [busy, setBusy] = useState(false);

  async function act(model: ModelId, action: "request" | "activate" | "deactivate") {
    setBusy(true);
    try {
      setData(await apiSend<SellerBusiness>("POST", "/api/seller/models", { model, action }));
      toast.success(action === "request" ? t("modelRequested") : t("saved"));
      if (action !== "request") void refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SellerShell title={t("modelsTitle")} subtitle={t("modelsSub")}>
      {failed ? <p className="text-sm text-[var(--sale)]">{t("loadFailed")}</p> : null}
      {!data ? (
        failed ? null : <PremiumLoader variant="panel" label={t("loading")} />
      ) : (
        <>
          <ul className="grid gap-3">
            {MODELS.map((model) => {
              const row = data.models.find((m) => m.model === model);
              const eligible = MODEL_TYPES[model].some((type) =>
                data.types.some((x) => x.type === type && x.status === "approved" && x.active),
              );
              const live = data.liveModels.includes(model);
              const count = listings.filter((l) => l.model === model || l.offers.some((o) => o.model === model)).length;
              const sold = orders.filter((o) => o.lines.some((l) => l.model === model)).length;
              return (
                <li key={model} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 p-4">
                  <h2 className="flex flex-wrap items-center gap-2 font-semibold">
                    {t(`model.${model}.name`)}
                    {row ? <StatusPill status={row.status} label={t(`modelStatus.${row.status}`)} /> : null}
                    {row?.status === "approved" && !live ? <StatusPill status="inactive" label={t("typeOff")} /> : null}
                  </h2>
                  <p className="mt-1 max-w-[64ch] text-sm text-[var(--muted)]">{t(`model.${model}.body`)}</p>
                  {row?.adminNote && row.status !== "approved" ? (
                    <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-[var(--sale)]">
                      {t("noteFromSolangi")}: {row.adminNote}
                    </p>
                  ) : null}
                  {row ? <p className="mt-2 text-xs text-[var(--muted)]">{t("modelCounts", { listings: count, orders: sold })}</p> : null}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {!row || row.status === "rejected" ? (
                      eligible ? (
                        <button type="button" className={primaryBtn} disabled={busy} onClick={() => void act(model, "request")}>
                          {t("requestModel")}
                        </button>
                      ) : (
                        <p className="text-sm">
                          {t("needsType", { types: MODEL_TYPES[model].map((x) => t(`type.${x}.name`)).join(` ${t("or")} `) })}{" "}
                          <Link href="/seller/business" className="font-semibold text-[var(--teal)] hover:underline">
                            {t("typesTitle")}
                          </Link>
                        </p>
                      )
                    ) : null}
                    {row?.status === "approved" ? (
                      <button
                        type="button"
                        className={ghostBtn}
                        disabled={busy}
                        onClick={async () => {
                          const ok = await dialog.confirm({ title: t("deactivateTitle"), message: t("deactivateModelBody"), confirmLabel: t("deactivate") });
                          if (ok) void act(model, "deactivate");
                        }}
                      >
                        {t("deactivate")}
                      </button>
                    ) : null}
                    {row?.status === "inactive" ? (
                      <button type="button" className={primaryBtn} disabled={busy} onClick={() => void act(model, "activate")}>
                        {t("activate")}
                      </button>
                    ) : null}
                    {row && count ? (
                      <Link href={`/seller/listings?model=${model}`} className="text-sm font-semibold text-[var(--teal)] hover:underline">
                        {t("seeListings")}
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <SellerCommissionRates />
          <BusinessHistory rows={data.history.filter((h) => h.scope === "model")} />
        </>
      )}
    </SellerShell>
  );
}
