"use client";

import { useTranslations } from "next-intl";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, StatusPill } from "@/components/admin/AdminBits";
import { useApi } from "@/lib/use-api";
import { SellerShell } from "./SellerShell";

type RankData = {
  rank: number;
  frozen: boolean;
  salesPkr: number;
  waitingPkr: number;
  byModel: Record<string, number>;
  levels: { level: number; name: string; targetPkr: number; rewardPkr: number; gift: string; benefits: string }[];
  grants: { level: number; status: string; giftStatus: string; note: string; amountPkr: number; gift: string; reachedAt: string; decidedAt: string | null }[];
};

export function SellerRank() {
  const to = useTranslations("Ops");
  return (
    <SellerShell title={to("rankTitle")} subtitle={to("rankSub")}>
      <Rank />
    </SellerShell>
  );
}

function Rank() {
  const to = useTranslations("Ops");
  const tm = useTranslations("Market");
  const { format } = useCurrency();
  const { data: d, failed } = useApi<RankData>("/api/seller/rank");
  if (failed) return <EmptyState>{to("loadFailed")}</EmptyState>;
  if (!d) return <PremiumLoader variant="panel" label={to("loading")} />;
  const current = d.levels.find((l) => l.level === d.rank);
  const next = d.levels.find((l) => l.level > d.rank);
  const done = next ? Math.min(100, Math.floor((d.salesPkr / next.targetPkr) * 100)) : 100;
  return (
    <>
      <section className="mb-6 rounded-xl border border-[var(--line)] bg-[var(--mist)]/40 p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{to("yourRank")}</p>
        <p className="mt-1 font-display text-2xl font-semibold">{current?.name ?? to("noRank")}</p>
        <p className="mt-1 text-sm">{to("rankSales", { amount: format(d.salesPkr) })}</p>
        {next ? (
          <>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--line)]" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={100} aria-label={next.name}>
              <div className="h-full rounded-full bg-[var(--teal)]" style={{ width: `${done}%` }} />
            </div>
            <p className="mt-2 text-sm text-[var(--muted)]">{to("rankNext", { amount: format(Math.max(0, next.targetPkr - d.salesPkr)), rank: next.name, pct: done })}</p>
          </>
        ) : null}
        {d.waitingPkr ? <p className="mt-1 text-sm text-[var(--muted)]">{to("rankWaiting", { amount: format(d.waitingPkr) })}</p> : null}
        {d.frozen ? <p className="mt-2 text-sm font-semibold text-[var(--sale)]">{to("rankFrozen")}</p> : null}
        {Object.keys(d.byModel).length > 1 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">
            {Object.entries(d.byModel).map(([m, v]) => `${m ? tm(`model.${m}.short`) : "-"}: ${format(v)}`).join(" · ")}
          </p>
        ) : null}
      </section>
      <ol className="grid gap-3">
        {d.levels.map((l) => {
          const g = d.grants.find((x) => x.level === l.level);
          return (
            <li key={l.level} className={`rounded-xl border p-4 text-sm ${l.level <= d.rank ? "border-[var(--teal)]" : "border-[var(--line)]"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">
                  {l.level}. {l.name}
                </p>
                <p className="text-[var(--muted)]">{to("rankTarget", { amount: format(l.targetPkr) })}</p>
              </div>
              <p className="mt-1">
                {[l.rewardPkr ? format(l.rewardPkr) : "", l.gift].filter(Boolean).join(" + ")}
                <span className="block text-[var(--muted)]">{l.benefits}</span>
              </p>
              {g ? (
                <p className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusPill status={g.status} label={to(`grant.${g.status}`)} />
                  <span className="text-xs text-[var(--muted)]">{to("reachedOn", { date: g.reachedAt.slice(0, 10) })}</span>
                  {g.giftStatus ? <span className="text-xs font-semibold">{to(`gift.${g.giftStatus}`)}</span> : null}
                  {g.status === "approved" ? (
                    <a href={`/api/seller/rank/${l.level}/certificate`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[var(--teal)] hover:underline">
                      {to("certificate")}
                    </a>
                  ) : null}
                  {g.note ? <span className="basis-full text-xs">{g.note}</span> : null}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-sm text-[var(--muted)]">{to("rankHow")}</p>
    </>
  );
}
