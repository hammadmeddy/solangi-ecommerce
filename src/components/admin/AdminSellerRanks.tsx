"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useDialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toaster";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { apiSend } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import { AdminShell } from "./AdminShell";
import { EmptyState, FilterTabs, StatCard, StatusPill, dangerBtn, ghostBtn, inputClass, primaryBtn } from "./AdminBits";

type Level = { level: number; name: string; targetPkr: number; rewardPkr: number; gift: string; benefits: string; active: boolean };
type Grant = { id: string; level: number; rankName: string; salesPkr: number; amountPkr: number; gift: string; giftCostPkr: number; status: string; giftStatus: string; note: string; createdAt: string; store: string; phone: string };
type Seller = { userId: string; name: string; sellerRank: number; rankFrozen: boolean; rankAdjustPkr: number; salesPkr: number; waitingPkr: number };
type Data = { levels: Level[]; budget: { commissionPkr: number; costsPkr: number; pct: number; totalPkr: number; usedPkr: number; leftPkr: number }; sellers: Seller[]; grants: Grant[] };
const small = "!px-3.5 !py-1.5 !text-xs";

export function AdminSellerRanks() {
  const to = useTranslations("Ops");
  return (
    <AdminShell title={to("adminRanksTitle")} subtitle={to("adminRanksSub")}>
      <Ranks />
    </AdminShell>
  );
}

function Ranks() {
  const to = useTranslations("Ops");
  const t = useTranslations("Admin");
  const { format } = useCurrency();
  const dialog = useDialog();
  const toast = useToast();
  const { data, failed, reload } = useApi<Data>("/api/admin/seller-ranks");
  const [tab, setTab] = useState<"rewards" | "sellers" | "levels">("rewards");
  if (failed && !data) return <EmptyState>{to("loadFailed")}</EmptyState>;
  if (!data) return <PremiumLoader variant="panel" label={to("loading")} />;
  const b = data.budget;

  async function send(body: object) {
    try {
      await apiSend("PATCH", "/api/admin/seller-ranks", body);
      toast.success(to("saved"));
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : to("failed"));
    }
  }
  /** Asks for a whole number of rupees; null when closed or not a number. */
  async function askAmount(message: string, start: number) {
    const v = await dialog.prompt({ message, defaultValue: String(start), multiline: false, minLength: 1 });
    if (v === null) return null;
    const n = Number(v.replace(/,/g, ""));
    if (Number.isInteger(n)) return n;
    toast.error(to("wholeRupees"));
    return null;
  }
  const why = (message: string) => dialog.prompt({ message, minLength: 3, tone: "danger" });
  const btn = (label: string, cls: string, onClick: () => void) => (
    <button type="button" className={`${cls} ${small}`} onClick={onClick}>
      {label}
    </button>
  );

  return (
    <>
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label={to("budgetTotal")} value={format(b.totalPkr)} hint={to("budgetHow", { pct: b.pct, commission: format(b.commissionPkr), costs: format(b.costsPkr) })} />
        <StatCard label={to("budgetUsed")} value={format(b.usedPkr)} />
        <StatCard label={to("budgetLeft")} value={format(b.leftPkr)} />
      </div>
      <FilterTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: "rewards", label: to("rankRewards"), count: data.grants.filter((g) => g.status === "pending").length },
          { value: "sellers", label: t("navSellers") },
          { value: "levels", label: to("rankLevels") },
        ]}
      />
      {tab === "rewards" ? (
        data.grants.length === 0 ? (
          <EmptyState>{to("noneYet")}</EmptyState>
        ) : (
          <ul className="grid gap-2">
            {data.grants.map((g) => (
              <li key={g.id} className="rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {g.store} · {g.rankName} <StatusPill status={g.status} label={to(`grant.${g.status}`)} />
                  {g.giftStatus ? <span className="text-xs font-medium">{to(`gift.${g.giftStatus}`)}</span> : null}
                </p>
                <p>{[g.amountPkr ? format(g.amountPkr) : "", g.gift].filter(Boolean).join(" + ")}</p>
                <p className="text-xs text-[var(--muted)]">
                  {[g.createdAt.slice(0, 10), g.phone, to("rankSales", { amount: format(g.salesPkr) }), g.giftCostPkr ? to("giftCostLine", { amount: format(g.giftCostPkr) }) : "", g.note].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
                  {g.status === "pending" ? (
                    <>
                      {btn(t("approve"), primaryBtn, async () => {
                        const giftCostPkr = g.gift ? await askAmount(to("giftCostAsk", { gift: g.gift }), 0) : 0;
                        if (giftCostPkr === null) return;
                        if (await dialog.confirm(to("grantConfirm", { store: g.store, amount: format(g.amountPkr) }))) void send({ action: "approve", id: g.id, giftCostPkr });
                      })}
                      {btn(t("reject"), dangerBtn, async () => {
                        const note = await why(to("whyAsk"));
                        if (note) void send({ action: "reject", id: g.id, note });
                      })}
                    </>
                  ) : null}
                  {g.status === "approved" && g.gift && g.giftStatus !== "delivered"
                    ? (["sent", "delivered"] as const).filter((s) => s !== g.giftStatus).map((s) => <span key={s}>{btn(to(`gift.${s}`), ghostBtn, () => void send({ action: "gift", id: g.id, giftStatus: s }))}</span>)
                    : null}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : null}
      {tab === "sellers" ? (
        <ul className="grid gap-2">
          {data.sellers.map((s) => (
            <li key={s.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {s.name} · {data.levels.find((l) => l.level === s.sellerRank)?.name ?? to("noRank")}
                  {s.rankFrozen ? <StatusPill status="suspended" label={to("frozen")} /> : null}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {to("rankSales", { amount: format(s.salesPkr) })}
                  {s.waitingPkr ? ` · ${to("rankWaiting", { amount: format(s.waitingPkr) })}` : ""}
                  {s.rankAdjustPkr ? ` · ${to("corrected", { amount: format(s.rankAdjustPkr) })}` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                {btn(to("correct"), ghostBtn, async () => {
                  const rankAdjustPkr = await askAmount(to("correctAsk"), s.rankAdjustPkr);
                  if (rankAdjustPkr === null) return;
                  const note = await why(to("whyAsk"));
                  if (note) void send({ action: "correct", sellerId: s.userId, rankAdjustPkr, note });
                })}
                {btn(to(s.rankFrozen ? "unfreeze" : "freeze"), s.rankFrozen ? ghostBtn : dangerBtn, async () => {
                  const note = await why(to("whyAsk"));
                  if (note) void send({ action: "freeze", sellerId: s.userId, frozen: !s.rankFrozen, note });
                })}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {tab === "levels" ? (
        <div className="grid gap-3">
          <p className="text-sm text-[var(--muted)]">{to("levelsHow")}</p>
          {data.levels.map((l) => (
            <LevelForm key={l.level} l={l} onSave={(v) => void send({ action: "level", ...v })} />
          ))}
        </div>
      ) : null}
    </>
  );
}

function LevelForm({ l, onSave }: { l: Level; onSave: (v: object) => void }) {
  const to = useTranslations("Ops");
  const [f, setF] = useState({ targetPkr: String(l.targetPkr), rewardPkr: String(l.rewardPkr), gift: l.gift, benefits: l.benefits, active: l.active });
  const field = (key: "targetPkr" | "rewardPkr" | "gift" | "benefits", more: object) => (
    <label className="grid gap-1 text-xs font-medium">
      {to(`level.${key}`)}
      <input value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} className={inputClass} {...more} />
    </label>
  );
  return (
    <form
      className="grid gap-3 rounded-xl border border-[var(--line)] p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ level: l.level, targetPkr: Number(f.targetPkr), rewardPkr: Number(f.rewardPkr), gift: f.gift, benefits: f.benefits, active: f.active });
      }}
    >
      <h2 className="font-semibold sm:col-span-2">
        {l.level}. {l.name}
      </h2>
      {field("targetPkr", { type: "number", min: 1, required: true })}
      {field("rewardPkr", { type: "number", min: 0, required: true })}
      {field("gift", { maxLength: 180 })}
      {field("benefits", { maxLength: 180 })}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {to("on")}
      </label>
      <button type="submit" className={`${primaryBtn} w-fit`}>
        {to("save")}
      </button>
    </form>
  );
}
