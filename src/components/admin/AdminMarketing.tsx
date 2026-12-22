"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toaster";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { CampaignItem } from "@/components/seller/SellerMarketing";
import { apiSend } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import type { CampaignRow } from "@/lib/campaigns";
import type { ClientCoupon } from "@/lib/coupon-admin";
import { AdminShell } from "./AdminShell";
import { EmptyState, FilterTabs, StatusPill, dangerBtn, ghostBtn, primaryBtn } from "./AdminBits";

type Data = { campaigns: CampaignRow[]; coupons: (ClientCoupon & { suspended: boolean; store: string })[] };
const small = "!px-3.5 !py-1.5 !text-xs";

export function AdminMarketing() {
  const to = useTranslations("Ops");
  return (
    <AdminShell title={to("adminMarketingTitle")} subtitle={to("adminMarketingSub")}>
      <Marketing />
    </AdminShell>
  );
}

function Marketing() {
  const to = useTranslations("Ops");
  const t = useTranslations("Admin");
  const { format } = useCurrency();
  const dialog = useDialog();
  const toast = useToast();
  const { data, failed, reload } = useApi<Data>("/api/admin/marketing");
  const [tab, setTab] = useState<"pending" | "campaigns" | "coupons">("pending");
  if (failed && !data) return <EmptyState>{to("loadFailed")}</EmptyState>;
  if (!data) return <PremiumLoader variant="panel" label={to("loading")} />;
  const pending = data.campaigns.filter((c) => c.status === "pending");

  async function act(what: "campaign" | "coupon", id: string, action: "approve" | "reject" | "suspend" | "restore") {
    let note: string | null | undefined;
    if (action === "reject" || action === "suspend") {
      note = await dialog.prompt({ message: to("whyAsk"), minLength: 3, tone: "danger" });
      if (!note) return;
    }
    try {
      await apiSend("PATCH", "/api/admin/marketing", { what, id, action, note });
      toast.success(to("saved"));
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : to("failed"));
    }
  }
  const btn = (label: string, cls: string, onClick: () => void) => (
    <button type="button" className={`${cls} ${small}`} onClick={onClick}>
      {label}
    </button>
  );
  const rows = tab === "pending" ? pending : data.campaigns;

  return (
    <>
      <FilterTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: "pending", label: to("campaign.pending"), count: pending.length },
          { value: "campaigns", label: to("marketing_campaigns") },
          { value: "coupons", label: to("marketing_coupons") },
        ]}
      />
      {tab === "coupons" ? (
        data.coupons.length === 0 ? (
          <EmptyState>{to("noneYet")}</EmptyState>
        ) : (
          <ul className="grid gap-2">
            {data.coupons.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
                <div>
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <span dir="ltr">{c.code}</span> · {c.kind === "percent" ? `${c.value}%` : format(c.value)}
                    <StatusPill status={c.suspended ? "suspended" : c.active ? "active" : "inactive"} label={to(c.suspended ? "campaign.suspended" : c.active ? "on" : "off")} />
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {c.store} · {to("usedLine", { n: c.usedCount, limit: c.usageLimit ?? "∞" })}
                    {c.expiresAt ? ` · ${to("endsOn", { date: c.expiresAt.slice(0, 10) })}` : ""}
                  </p>
                </div>
                {c.suspended ? btn(to("restore"), ghostBtn, () => void act("coupon", c.id, "restore")) : btn(to("suspend"), dangerBtn, () => void act("coupon", c.id, "suspend"))}
              </li>
            ))}
          </ul>
        )
      ) : rows.length === 0 ? (
        <EmptyState>{to("noneYet")}</EmptyState>
      ) : (
        <ul className="grid gap-3">
          {rows.map((c) => (
            <CampaignItem key={c.id} c={c} showStore>
              {c.status === "pending" ? (
                <>
                  {btn(t("approve"), primaryBtn, () => void act("campaign", c.id, "approve"))}
                  {btn(t("reject"), dangerBtn, () => void act("campaign", c.id, "reject"))}
                </>
              ) : c.status === "running" || c.status === "scheduled" ? (
                btn(to("suspend"), dangerBtn, () => void act("campaign", c.id, "suspend"))
              ) : c.status === "suspended" ? (
                btn(to("restore"), ghostBtn, () => void act("campaign", c.id, "restore"))
              ) : null}
            </CampaignItem>
          ))}
        </ul>
      )}
    </>
  );
}
