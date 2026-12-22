"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AdminShell } from "./AdminShell";
import { EmptyState, FilterTabs, ghostBtn, inputClass, primaryBtn, StatCard } from "./AdminBits";
import { apiGet, apiSend } from "@/lib/api-client";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useToast } from "@/components/ui/Toaster";
import type { ClientCoinTxn } from "@/lib/coins";
import { CoinCashOuts, CoinTransactions, RewardDistribution, type Grant } from "./AdminRewardPanels";

type Settings = {
  coinSharePct: number;
  coinValuePkr: number;
  coinMaxRedeemPct: number;
  referrerCoins: number;
  refereeCoins: number;
  minCoinWithdrawal: number;
};
type Rank = {
  level: number;
  name: string;
  nameUr: string;
  coinsRequired: number;
  rewardPkr: number;
  giftReward: string;
  perks: string;
  active: boolean;
};
type Snapshot = {
  settings: Settings;
  ranks: Rank[];
  grants: Grant[];
  totals: {
    coinsOutstanding: number;
    coinsEverEarned: number;
    rewardsPaidPkr: number;
    rewardsPaid: number;
    pendingRewards: number;
    membersByLevel: Record<string, number>;
  };
};
type Member = { id: string; name: string; phone: string; email: string | null; coinBalance: number; coinsEarnedTotal: number; rankLevel: number; rankCoins?: number; referralCode: string | null };
type Tab = "rules" | "members" | "distribution" | "cashouts" | "transactions";

export function AdminRewards() {
  const t = useTranslations("Admin");
  const tm = useTranslations("Member");
  const tr = useTranslations("Rewards");
  const { format } = useCurrency();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("rules");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [settings, setSettings] = useState<Record<keyof Settings, string> | null>(null);
  const [ranks, setRanks] = useState<Rank[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Member | null>(null);
  const [history, setHistory] = useState<ClientCoinTxn[]>([]);
  const [memberRewards, setMemberRewards] = useState<
    { id: string; rankName: string; amountPkr: number; gift: string; status: string; createdAt: string }[]
  >([]);
  const [adjust, setAdjust] = useState({ direction: "credit" as "credit" | "debit", amount: "", note: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const apply = useCallback((s: Snapshot) => {
    setSnap(s);
    setSettings(Object.fromEntries(Object.entries(s.settings).map(([k, v]) => [k, String(v)])) as Record<keyof Settings, string>);
    setRanks(s.ranks);
  }, []);

  const load = useCallback(async () => {
    try {
      apply(await apiGet<Snapshot>("/api/admin/rewards"));
    } catch {
      setError(t("rewardsLoadFailed"));
    }
  }, [apply, t]);

  const loadMembers = useCallback(async (search: string) => {
    try {
      const d = await apiGet<{ members: Member[] }>(`/api/admin/rewards/members${search ? `?q=${encodeURIComponent(search)}` : ""}`);
      setMembers(d.members);
    } catch {
      setError(t("rewardsLoadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
    void loadMembers("");
  }, [load, loadMembers]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const body = {
        settings: Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, Number(v)])),
        ranks: ranks.map((r) => ({ ...r, coinsRequired: Number(r.coinsRequired), rewardPkr: Number(r.rewardPkr) })),
      };
      apply(await apiSend<Snapshot>("PATCH", "/api/admin/rewards", body));
      toast.success(t("saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function openMember(m: Member) {
    setSelected(m);
    setAdjust({ direction: "credit", amount: "", note: "" });
    try {
      const d = await apiGet<{
        user: Member;
        transactions: ClientCoinTxn[];
        rewards: { id: string; rankName: string; amountPkr: number; gift: string; status: string; createdAt: string }[];
      }>(`/api/admin/rewards/members/${m.id}`);
      setSelected({ ...m, ...d.user });
      setHistory(d.transactions);
      setMemberRewards(d.rewards);
    } catch {
      setHistory([]);
    }
  }

  async function submitAdjust(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const n = Math.floor(Number(adjust.amount));
    if (!n || n <= 0) return;
    try {
      const res = await apiSend<{ rankUps: { name: string }[] }>("POST", `/api/admin/rewards/members/${selected.id}`, {
        amount: adjust.direction === "credit" ? n : -n,
        note: adjust.note.trim(),
      });
      toast.success(t("coinsAdjusted"), res.rankUps.length ? t("coinsRankUp", { rank: res.rankUps.map((r) => r.name).join(", ") }) : undefined);
      await Promise.all([openMember(selected), loadMembers(q), load()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    }
  }

  const setRank = (level: number, patch: Partial<Rank>) =>
    setRanks((cur) => cur.map((r) => (r.level === level ? { ...r, ...patch } : r)));
  const rankName = (level: number) => snap?.ranks.find((r) => r.level === level)?.name ?? tr("noRank");

  const settingField = (key: keyof Settings, label: string, suffix: string, hint: string, step: string = "1") =>
    settings ? (
      <label className="grid gap-1 text-xs font-medium">
        {label}
        <span className="flex items-center gap-1.5">
          <input
            type="number"
            min={0}
            step={step}
            required
            value={settings[key]}
            onChange={(e) => setSettings({ ...settings, [key]: e.target.value })}
            className={`${inputClass} w-28`}
          />
          <span className="text-sm">{suffix}</span>
        </span>
        <span className="font-normal text-[var(--muted)]">{hint}</span>
      </label>
    ) : null;

  return (
    <AdminShell title={t("rewardsTitle")} subtitle={t("rewardsSub")}>
      {error ? <p className="mb-4 text-sm text-[var(--sale)]">{error}</p> : null}
      {snap ? (
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label={t("coinsOutstanding")} value={`🪙 ${snap.totals.coinsOutstanding.toLocaleString()}`} hint={format(Math.floor((snap.totals.coinsOutstanding * Math.round(snap.settings.coinValuePkr * 100)) / 100))} />
          <StatCard label={t("coinsEverEarned")} value={snap.totals.coinsEverEarned.toLocaleString()} />
          <StatCard label={t("rankRewardsPaid")} value={format(snap.totals.rewardsPaidPkr)} hint={t("rankRewardsCount", { n: snap.totals.rewardsPaid })} />
          <StatCard
            label={t("membersRanked")}
            value={Object.entries(snap.totals.membersByLevel).filter(([l]) => l !== "0").reduce((s, [, n]) => s + n, 0)}
          />
        </div>
      ) : null}

      <FilterTabs<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "rules", label: t("tabRules") },
          { value: "distribution", label: t("tabRewardHistory"), count: snap?.totals.pendingRewards },
          { value: "cashouts", label: t("tabCashouts") },
          { value: "members", label: t("tabMembers") },
          { value: "transactions", label: t("tabTransactions") },
        ]}
      />

      {tab === "rules" ? (
        <form onSubmit={save} className="grid gap-6">
          <section className="grid gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-4">
            <h2 className="font-display text-lg font-semibold">{t("coinRules")}</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {settingField("coinSharePct", t("coinSharePct"), "%", t("coinSharePctHint"))}
              {settingField("coinValuePkr", t("coinValuePkr"), "Rs", t("coinValuePkrHint"), "0.01")}
              {settingField("coinMaxRedeemPct", t("coinMaxRedeemPct"), "%", t("coinMaxRedeemPctHint"))}
              {settingField("referrerCoins", t("referrerCoins"), "🪙", t("referrerCoinsHint"))}
              {settingField("refereeCoins", t("refereeCoins"), "🪙", t("refereeCoinsHint"))}
              {settingField("minCoinWithdrawal", t("minCoinWithdrawal"), "🪙", t("minCoinWithdrawalHint"))}
            </div>
          </section>

          <section className="grid gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-4">
            <h2 className="font-display text-lg font-semibold">{t("ranksTitle")}</h2>
            <p className="text-xs text-[var(--muted)]">{t("ranksBody")}</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="text-left text-xs text-[var(--muted)]">
                  <tr>
                    <th className="py-1 pr-2 font-medium">#</th>
                    <th className="py-1 pr-2 font-medium">{t("rankName")}</th>
                    <th className="py-1 pr-2 font-medium">{t("rankNameUr")}</th>
                    <th className="py-1 pr-2 font-medium">{t("rankCoins")}</th>
                    <th className="py-1 pr-2 font-medium">{t("rankReward")}</th>
                    <th className="py-1 pr-2 font-medium">{t("rankGift")}</th>
                    <th className="py-1 pr-2 font-medium">{t("rankMembers")}</th>
                  </tr>
                </thead>
                <tbody>
                  {ranks.map((r) => (
                    <tr key={r.level} className="border-t border-[var(--line)]">
                      <td className="py-2 pr-2 font-bold">{r.level}</td>
                      <td className="py-2 pr-2">
                        <input required value={r.name} onChange={(e) => setRank(r.level, { name: e.target.value })} className={`${inputClass} w-full !py-1.5`} aria-label={t("rankName")} />
                      </td>
                      <td className="py-2 pr-2">
                        <input dir="rtl" value={r.nameUr} onChange={(e) => setRank(r.level, { nameUr: e.target.value })} className={`${inputClass} w-full !py-1.5`} aria-label={t("rankNameUr")} />
                      </td>
                      <td className="py-2 pr-2">
                        <input type="number" min={1} required value={r.coinsRequired} onChange={(e) => setRank(r.level, { coinsRequired: Number(e.target.value) })} className={`${inputClass} w-28 !py-1.5`} aria-label={t("rankCoins")} />
                      </td>
                      <td className="py-2 pr-2">
                        <input type="number" min={0} required value={r.rewardPkr} onChange={(e) => setRank(r.level, { rewardPkr: Number(e.target.value) })} className={`${inputClass} w-28 !py-1.5`} aria-label={t("rankReward")} />
                      </td>
                      <td className="py-2 pr-2">
                        <input value={r.giftReward} onChange={(e) => setRank(r.level, { giftReward: e.target.value })} placeholder={t("rankGiftHint")} className={`${inputClass} w-36 !py-1.5`} aria-label={t("rankGift")} />
                      </td>
                      <td className="py-2 pr-2 text-[var(--muted)]">{snap?.totals.membersByLevel[String(r.level)] ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <button type="submit" disabled={saving} className={`${primaryBtn} w-fit`}>
            {t("save")}
          </button>
        </form>
      ) : tab === "members" ? (
        selected ? (
          <div className="grid gap-4">
            <button type="button" className="w-fit text-sm font-semibold text-[var(--teal)] hover:underline" onClick={() => setSelected(null)}>
              ← {t("membersBack")}
            </button>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-xl font-semibold">
                {selected.name} <span className="text-sm font-normal text-[var(--muted)]">{selected.phone}</span>
              </h2>
              <p className="text-sm">
                🪙 <strong>{selected.coinBalance.toLocaleString()}</strong> · {t("lifetimeShort", { n: selected.coinsEarnedTotal.toLocaleString() })} · {rankName(selected.rankLevel)}
                {selected.rankCoins != null ? ` · ${tm("towardNext", { n: Math.max(0, selected.rankCoins).toLocaleString() })}` : ""}
              </p>
            </div>
            <form onSubmit={submitAdjust} className="grid gap-2 rounded-xl border border-[var(--line)] bg-white/80 p-3 sm:grid-cols-[auto_8rem_1fr_auto] sm:items-end">
              <label className="grid gap-1 text-xs font-medium">
                {t("adjustType")}
                <select value={adjust.direction} onChange={(e) => setAdjust({ ...adjust, direction: e.target.value as "credit" | "debit" })} className={inputClass}>
                  <option value="credit">{t("coinsAdd")}</option>
                  <option value="debit">{t("coinsRemove")}</option>
                </select>
              </label>
              <label className="grid gap-1 text-xs font-medium">
                {t("coinsAmount")}
                <input type="number" min={1} required value={adjust.amount} onChange={(e) => setAdjust({ ...adjust, amount: e.target.value })} className={inputClass} />
              </label>
              <label className="grid gap-1 text-xs font-medium">
                {t("adjustReason")}
                <input required minLength={3} value={adjust.note} onChange={(e) => setAdjust({ ...adjust, note: e.target.value })} className={inputClass} />
              </label>
              <button type="submit" className={primaryBtn}>
                {t("save")}
              </button>
            </form>
            <section>
              <h3 className="mb-1 text-sm font-semibold">{t("rankHistory")}</h3>
              {memberRewards.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">{t("rankHistoryEmpty")}</p>
              ) : (
                <ul className="grid gap-1 text-sm">
                  {memberRewards.map((g) => (
                    <li key={g.id} className="flex flex-wrap justify-between gap-2 border-b border-[var(--line)] py-1">
                      <span>
                        {g.rankName} · {g.createdAt.slice(0, 10)}
                      </span>
                      <span className="text-xs">
                        {g.amountPkr ? format(g.amountPkr) : ""}
                        {g.gift ? ` 🎁 ${g.gift}` : ""} · {tr(`rStatus.${g.status}`)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <h3 className="text-sm font-semibold">{t("coinHistory")}</h3>
            {history.length === 0 ? (
              <EmptyState>{tr("historyEmpty")}</EmptyState>
            ) : (
              <ul className="grid gap-1 rounded-xl border border-[var(--line)] bg-white/70 p-2 text-sm">
                {history.map((x) => (
                  <li key={x.id} className="flex flex-wrap justify-between gap-2 border-b border-[var(--line)] px-2 py-1.5 last:border-0">
                    <span>
                      {tr(`kind.${x.kind}`)}
                      {x.refType === "order" && x.refId ? <span className="text-[var(--muted)]"> · {x.refId}</span> : null}
                      {x.note ? <span className="block text-xs text-[var(--muted)]">{x.note}</span> : null}
                      <span className="block text-xs text-[var(--muted)]">{new Date(x.createdAt).toLocaleString()}</span>
                    </span>
                    <span className={`font-semibold ${x.amount > 0 ? "text-[var(--teal)]" : "text-[var(--sale)]"}`}>
                      {x.amount > 0 ? "+" : "−"}
                      {Math.abs(x.amount).toLocaleString()}
                      <span className="block text-right text-xs font-normal text-[var(--muted)]">{x.balanceAfter.toLocaleString()}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <>
            <form
              className="mb-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void loadMembers(q.trim());
              }}
            >
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("walletSearch")} aria-label={t("walletSearch")} className={`${inputClass} flex-1`} />
              <button type="submit" className={ghostBtn}>
                {t("search")}
              </button>
            </form>
            {members.length === 0 ? (
              <EmptyState>{q ? t("walletNoMatch") : t("membersEmpty")}</EmptyState>
            ) : (
              <ul className="grid gap-2">
                {members.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => void openMember(m)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 px-4 py-3 text-left text-sm hover:border-[var(--teal)]"
                    >
                      <span>
                        <span className="font-semibold">{m.name}</span>
                        <span className="block text-xs text-[var(--muted)]">
                          {m.phone}
                          {m.referralCode ? ` · ${m.referralCode}` : ""}
                        </span>
                      </span>
                      <span className="text-right text-xs">
                        <span className="block text-sm font-semibold">🪙 {m.coinBalance.toLocaleString()}</span>
                        {rankName(m.rankLevel)} · {t("lifetimeShort", { n: m.coinsEarnedTotal.toLocaleString() })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )
      ) : tab === "distribution" ? (
        <RewardDistribution grants={snap?.grants ?? []} onChanged={load} />
      ) : tab === "cashouts" ? (
        <CoinCashOuts onChanged={load} />
      ) : (
        <CoinTransactions />
      )}
    </AdminShell>
  );
}
