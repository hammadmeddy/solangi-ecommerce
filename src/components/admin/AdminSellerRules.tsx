"use client";

import { FormEvent, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/Toaster";
import { apiSend } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import { SELLER_FEATURES } from "@/lib/seller-features";
import type { AdminSiteSettings } from "@/app/api/admin/settings/route";
import { inputClass, primaryBtn } from "./AdminBits";

const NUMBERS = ["acceptHours", "sellerMinWithdrawalPkr", "sellerMaxWithdrawalPkr", "sellerWithdrawalFeePkr", "sellerCostsPkr", "sellerRewardPct"] as const;
const METHODS = ["bank", "jazzcash", "easypaisa"];

/** Rules for sellers: order acceptance, withdrawals, rewards and which tools are switched on. */
export function AdminSellerRules() {
  const to = useTranslations("Ops");
  const toast = useToast();
  const { data } = useApi<{ settings: AdminSiteSettings }>("/api/admin/settings");
  const [f, setF] = useState<AdminSiteSettings | null>(null);
  useEffect(() => {
    if (data) setF(data.settings);
  }, [data]);
  if (!f) return null;

  async function save(e: FormEvent) {
    e.preventDefault();
    const { defaultCommissionPct: _c, returnWindowDays: _r, minWithdrawalPkr: _m, ...rules } = f!;
    try {
      await apiSend("PATCH", "/api/admin/settings", rules);
      toast.success(to("saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : to("failed"));
    }
  }
  const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <form className="mt-10 grid gap-3 border-t border-[var(--line)] pt-6" onSubmit={save}>
      <h2 className="text-sm font-semibold">{to("rulesTitle")}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {NUMBERS.map((k) => (
          <label key={k} className="grid gap-1 text-xs font-medium">
            {to(`rule.${k}`)}
            <input type="number" required min={k === "acceptHours" ? 1 : 0} value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} className={inputClass} />
          </label>
        ))}
        <label className="grid gap-1 text-xs font-medium sm:col-span-2">
          {to("rule.supportHours")}
          <input maxLength={120} value={f.supportHours} onChange={(e) => setF({ ...f, supportHours: e.target.value })} className={inputClass} />
        </label>
      </div>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <legend className="mb-1 text-xs font-medium">{to("rule.methods")}</legend>
        {METHODS.map((m) => (
          <label key={m} className="flex items-center gap-2">
            <input type="checkbox" checked={f.sellerPayoutMethods.includes(m)} onChange={() => setF({ ...f, sellerPayoutMethods: flip(f.sellerPayoutMethods, m) })} />
            {to(`method.${m}`)}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <legend className="mb-1 text-xs font-medium">{to("rule.features")}</legend>
        {SELLER_FEATURES.map((m) => (
          <label key={m} className="flex items-center gap-2">
            <input type="checkbox" checked={f.sellerFeatures.includes(m)} onChange={() => setF({ ...f, sellerFeatures: flip(f.sellerFeatures, m) })} />
            {to(`feature.${m}`)}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.notifyByEmail} onChange={(e) => setF({ ...f, notifyByEmail: e.target.checked })} />
        {to("rule.notifyByEmail")}
      </label>
      <button type="submit" disabled={!f.sellerPayoutMethods.length} className={`${primaryBtn} w-fit`}>
        {to("save")}
      </button>
    </form>
  );
}
