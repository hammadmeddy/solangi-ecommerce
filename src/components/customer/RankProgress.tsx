"use client";

import { useTranslations } from "next-intl";

/** Coins counted for the next rank. The count starts again from zero at each rank. */
export function RankProgress({ rank, coins, next }: { rank: string; coins: number; next: { coinsRequired: number; remaining: number } }) {
  const t = useTranslations("Member");
  const pct = Math.min(100, Math.max(0, (coins / next.coinsRequired) * 100));
  return (
    <div className="mt-3">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span>
          {t("nextRank")}: <strong>{rank}</strong>
        </span>
        <span>{t("coinsOf", { n: coins.toLocaleString(), target: next.coinsRequired.toLocaleString() })}</span>
      </div>
      <div
        className="h-2.5 overflow-hidden rounded-full bg-[var(--mist)]"
        role="progressbar"
        aria-label={`${t("nextRank")}: ${rank}`}
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-[var(--teal)]" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-[var(--muted)]">
        {t("toGo", { n: next.remaining.toLocaleString() })} {t("restart")}
      </p>
    </div>
  );
}
