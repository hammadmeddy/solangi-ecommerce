"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { EmptyState, ghostBtn, StatusPill } from "@/components/admin/AdminBits";
import { Avatar } from "@/components/ui/Avatar";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { accountId } from "@/lib/customer";
import { useApi } from "@/lib/use-api";
import { CustomerShell } from "./CustomerShell";
import { RankProgress } from "./RankProgress";

type Rank = { level: number; name: string; nameUr: string; coinsRequired: number; rewardPkr: number; giftReward: string; perks: string };
type Data = {
  coinBalance: number;
  coinsEarnedTotal: number;
  memberSince: string;
  rankLevel: number;
  rankCoins: number;
  ranks: Rank[];
  nextRank: { level: number; coinsRequired: number; remaining: number } | null;
  rewards: { id: string; level: number; rankName: string; amountPkr: number; gift: string; status: string; adminNote: string; createdAt: string }[];
};

export function CustomerMembership() {
  const tm = useTranslations("Member");
  return (
    <CustomerShell title={tm("title")} subtitle={tm("sub")}>
      <Membership />
    </CustomerShell>
  );
}

function Membership() {
  const tm = useTranslations("Member");
  const t = useTranslations("Rewards");
  const tc = useTranslations("Customer");
  const locale = useLocale();
  const { user } = useAuth();
  const { format } = useCurrency();
  const { data, failed } = useApi<Data>("/api/rewards");
  if (!user) return null;
  if (!data) return failed ? <EmptyState>{tc("loadFailed")}</EmptyState> : <PremiumLoader variant="panel" label={tc("loading")} />;

  const rankAt = (level?: number) => data.ranks.find((r) => r.level === level);
  const rankName = (r?: Rank, saved = "") => (r ? (locale === "ur" && r.nameUr ? r.nameUr : r.name) : saved || t("noRank"));
  const current = rankAt(data.rankLevel);
  const ready = (status?: string) => status === "approved" || status === "completed";

  return (
    <div className="grid gap-6">
      <section className="rounded-2xl bg-[var(--ink)] p-5 text-[var(--cream)]">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={user.name} at={user.avatarAt} size={64} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-2xl font-semibold">{user.name}</p>
            <p className="text-sm opacity-80">
              {user.id ? <span dir="ltr">{accountId(user.id)}</span> : null} · {tm("since", { date: data.memberSince.slice(0, 10) })}
            </p>
          </div>
          <div className="w-full border-t border-white/15 pt-3 sm:w-auto sm:border-0 sm:pt-0 sm:text-end">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">{t("yourRank")}</p>
            <p className="font-display text-2xl font-semibold">{rankName(current)}</p>
            <p className="text-xs opacity-80">{tm("activeMember")}</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--line)] bg-white/80 p-5">
        <h2 className="font-display text-lg font-semibold">{tm("nextTarget")}</h2>
        {data.nextRank ? <RankProgress rank={rankName(rankAt(data.nextRank.level))} coins={data.rankCoins} next={data.nextRank} /> : <p className="mt-2 text-sm text-[var(--teal)]">{t("topRank")}</p>}
        <p className="mt-3 text-sm">
          {tm("totals", { total: data.coinsEarnedTotal.toLocaleString(), available: data.coinBalance.toLocaleString() })}{" "}
          <Link href="/account/rewards" className="font-semibold text-[var(--teal)] hover:underline">
            {tm("coinHistory")}
          </Link>
        </p>
      </section>

      <section>
        <h2 className="font-display mb-2 text-lg font-semibold">{tm("ranksTitle")}</h2>
        <ol className="grid gap-2">
          {data.ranks.map((r) => {
            const reached = r.level <= data.rankLevel;
            const grant = data.rewards.find((g) => g.level === r.level);
            return (
              <li key={r.level} className={`rounded-xl border px-4 py-3 text-sm ${reached ? "border-[var(--teal)] bg-[var(--teal-soft)]" : "border-[var(--line)] bg-white/70"}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold">
                    {reached ? "✓ " : ""}
                    {r.level}. {rankName(r)}
                  </p>
                  <p className="text-xs text-[var(--muted)]">{t("needs", { n: r.coinsRequired.toLocaleString() })}</p>
                </div>
                <p className="text-xs">
                  {[r.rewardPkr ? t("reward", { amount: format(r.rewardPkr) }) : "", r.giftReward ? `🎁 ${r.giftReward}` : "", r.perks].filter(Boolean).join(" · ")}
                </p>
                {ready(grant?.status) ? (
                  <a href={`/api/rewards/${r.level}/certificate`} target="_blank" rel="noopener" className={`${ghostBtn} mt-2 inline-flex`}>
                    {tm("certificate")}
                  </a>
                ) : grant?.status === "pending" ? (
                  <p className="mt-1 text-xs text-[var(--muted)]">{tm("certificateLater")}</p>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      <section>
        <h2 className="font-display mb-2 text-lg font-semibold">{tm("rewardHistory")}</h2>
        {data.rewards.length === 0 ? <EmptyState>{t("rewardsEmpty")}</EmptyState> : null}
        <ul className="grid gap-2">
          {data.rewards.map((g) => (
            <li key={g.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{rankName(rankAt(g.level), g.rankName)}</span>
                <StatusPill status={g.status} label={t(`rStatus.${g.status}`)} />
              </div>
              <p className="text-xs text-[var(--muted)]">
                {[g.createdAt.slice(0, 10), g.amountPkr ? `${format(g.amountPkr)} ${t("toWalletShort")}` : "", g.gift ? `🎁 ${g.gift}` : ""].filter(Boolean).join(" · ")}
              </p>
              {g.adminNote ? <p className="mt-1 text-xs">{g.adminNote}</p> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
