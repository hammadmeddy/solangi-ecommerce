"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiGet } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { EmptyState, ghostBtn } from "@/components/admin/AdminBits";
import type { ClientCoinTxn } from "@/lib/coins";
import { CustomerShell } from "./CustomerShell";

type Rank = { level: number; name: string; nameUr: string; coinsRequired: number; rewardPkr: number; perks: string };
type RewardsData = {
  coinBalance: number;
  coinsEarnedTotal: number;
  rankLevel: number;
  ranks: Rank[];
  nextRank: { level: number; coinsRequired: number } | null;
  settings: { coinSharePct: number; coinValuePkr: number; coinMaxRedeemPct: number; referrerCoins: number; refereeCoins: number };
  referral: { code: string; joined: number; rewarded: number };
  transactions: ClientCoinTxn[];
  rewards: { id: string; level: number; rankName: string; amountPkr: number; createdAt: string }[];
};

export function CustomerRewards() {
  const t = useTranslations("Rewards");
  const tc = useTranslations("Customer");
  const locale = useLocale();
  const { format } = useCurrency();
  const toast = useToast();
  const [data, setData] = useState<RewardsData | null>(null);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    apiGet<RewardsData>("/api/rewards")
      .then(setData)
      .catch(() => setError(tc("loadFailed")));
  }, [tc]);

  const rankName = (r?: Rank) => (r ? (locale === "ur" && r.nameUr ? r.nameUr : r.name) : t("noRank"));

  const current = data?.ranks.find((r) => r.level === data.rankLevel);
  const prevTarget = current?.coinsRequired ?? 0;
  const progress =
    data?.nextRank != null
      ? Math.min(100, Math.max(0, ((data.coinsEarnedTotal - prevTarget) / (data.nextRank.coinsRequired - prevTarget)) * 100))
      : 100;
  const link = data ? `${origin}/${locale}/auth/register?ref=${data.referral.code}` : "";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  return (
    <CustomerShell title={t("title")} subtitle={t("sub")}>
      {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
      {!data ? (
        error ? null : <PremiumLoader variant="panel" label={tc("loading")} />
      ) : (
        <div className="grid gap-6">
          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-2xl bg-[var(--ink)] p-5 text-[var(--cream)]">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">{t("coins")}</p>
              <p className="font-display text-4xl font-semibold">
                🪙 {data.coinBalance.toLocaleString()}
              </p>
              <p className="mt-1 text-xs opacity-80">
                {t("coinsWorth", { amount: format(Math.max(0, data.coinBalance) * data.settings.coinValuePkr) })}
              </p>
              <p className="mt-3 text-xs opacity-80">{t("lifetime", { n: data.coinsEarnedTotal.toLocaleString() })}</p>
            </section>
            <section className="rounded-2xl border border-[var(--line)] bg-white/80 p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">{t("yourRank")}</p>
              <p className="font-display text-2xl font-semibold">{rankName(current)}</p>
              {data.nextRank ? (
                <>
                  <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--mist)]" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-[var(--teal)]" style={{ width: `${progress}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-[var(--muted)]">
                    {t("toNext", {
                      n: Math.max(0, data.nextRank.coinsRequired - data.coinsEarnedTotal).toLocaleString(),
                      rank: rankName(data.ranks.find((r) => r.level === data.nextRank!.level)),
                    })}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-[var(--teal)]">{t("topRank")}</p>
              )}
            </section>
          </div>

          <section>
            <h2 className="mb-2 font-display text-lg font-semibold">{t("ladderTitle")}</h2>
            <ol className="grid gap-2 sm:grid-cols-5">
              {data.ranks.map((r) => {
                const reached = r.level <= data.rankLevel;
                return (
                  <li
                    key={r.level}
                    className={`rounded-xl border p-3 text-sm ${
                      reached ? "border-[var(--teal)] bg-[var(--teal-soft)]" : "border-[var(--line)] bg-white/70"
                    }`}
                  >
                    <p className="text-xs font-bold text-[var(--muted)]">
                      {reached ? "✓ " : ""}
                      {t("level", { n: r.level })}
                    </p>
                    <p className="font-semibold">{rankName(r)}</p>
                    <p className="text-xs text-[var(--muted)]">{t("needs", { n: r.coinsRequired.toLocaleString() })}</p>
                    {r.rewardPkr ? <p className="mt-1 text-xs font-semibold text-[var(--teal)]">{t("reward", { amount: format(r.rewardPkr) })}</p> : null}
                    {r.perks ? <p className="mt-1 text-xs">{r.perks}</p> : null}
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 text-xs text-[var(--muted)]">
              {t("howEarn", { pct: data.settings.coinSharePct })} {t("howSpend", { pct: data.settings.coinMaxRedeemPct, value: format(data.settings.coinValuePkr) })}
            </p>
          </section>

          <section className="grid gap-3 rounded-2xl border border-[var(--line)] bg-white/80 p-5">
            <h2 className="font-display text-lg font-semibold">{t("referTitle")}</h2>
            <p className="text-sm text-[var(--muted)]">
              {t("referBody", { you: data.settings.referrerCoins, friend: data.settings.refereeCoins })}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded-lg bg-[var(--mist)] px-3 py-2 text-sm font-bold tracking-wider">{data.referral.code}</code>
              <input readOnly value={link} aria-label={t("referLink")} className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-xs" />
              <button type="button" className={ghostBtn} onClick={() => void copyLink()}>
                {t("copy")}
              </button>
            </div>
            <p className="text-xs text-[var(--muted)]">{t("referStats", { joined: data.referral.joined, rewarded: data.referral.rewarded })}</p>
          </section>

          <section>
            <h2 className="mb-2 font-display text-lg font-semibold">{t("rewardsTitle")}</h2>
            {data.rewards.length === 0 ? (
              <EmptyState>{t("rewardsEmpty")}</EmptyState>
            ) : (
              <ul className="grid gap-2">
                {data.rewards.map((g) => (
                  <li key={g.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 px-4 py-3 text-sm">
                    <span>
                      <span className="font-semibold">
                        {data.ranks.some((r) => r.level === g.level)
                          ? rankName(data.ranks.find((r) => r.level === g.level))
                          : g.rankName}
                      </span>
                      <span className="block text-xs text-[var(--muted)]">{g.createdAt.slice(0, 10)}</span>
                    </span>
                    <span className="font-semibold text-[var(--teal)]">
                      +{format(g.amountPkr)} · {t("toWallet")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="mb-2 font-display text-lg font-semibold">{t("historyTitle")}</h2>
            {data.transactions.length === 0 ? (
              <EmptyState>{t("historyEmpty")}</EmptyState>
            ) : (
              <ul className="grid gap-1 rounded-xl border border-[var(--line)] bg-white/70 p-2 text-sm">
                {data.transactions.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-2 py-2 last:border-0">
                    <span className="grid">
                      <span className="font-medium">
                        {t(`kind.${x.kind}`)}
                        {x.refType === "order" && x.refId ? <span className="text-[var(--muted)]"> · {x.refId}</span> : null}
                      </span>
                      {x.note ? <span className="text-xs text-[var(--muted)]">{x.note}</span> : null}
                      <span className="text-xs text-[var(--muted)]">{new Date(x.createdAt).toLocaleString()}</span>
                    </span>
                    <span className={`font-semibold ${x.amount > 0 ? "text-[var(--teal)]" : "text-[var(--sale)]"}`}>
                      {x.amount > 0 ? "+" : "−"}
                      {Math.abs(x.amount).toLocaleString()} 🪙
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </CustomerShell>
  );
}
