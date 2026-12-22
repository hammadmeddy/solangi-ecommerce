"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { apiGet, apiSend } from "@/lib/api-client";
import { useDialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toaster";
import { BusinessHistory, type HistoryRow } from "@/components/seller/BusinessHistory";
import { CATEGORIES } from "@/lib/categories";
import { CHECKS, MODELS, PROFILE_FIELDS, type ModelId } from "@/lib/marketplace";
import type { ClientSellerModel, ClientSellerType } from "@/lib/seller-business";
import { AdminShell } from "./AdminShell";
import { EmptyState, FilterTabs, StatusPill, dangerBtn, ghostBtn, inputClass, primaryBtn } from "./AdminBits";

type Row = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  store: { name: string; status: string } | null;
  types: ClientSellerType[];
  models: ClientSellerModel[];
  history: HistoryRow[];
};
type View = "waiting" | "all";

/** Decisions on seller types (section B) and marketplace models (section C). */
export function AdminSellerTypes() {
  const t = useTranslations("Market");
  const toast = useToast();
  const dialog = useDialog();
  const [view, setView] = useState<View>("waiting");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setRows((await apiGet<{ sellers: Row[] }>(`/api/admin/seller-business?view=${view}`)).sellers);
      setError("");
    } catch {
      setError(t("loadFailed"));
    }
  }, [view, t]);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    try {
      await apiSend("PATCH", "/api/admin/seller-business", body);
      toast.success(t("saved"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  /** Asks for the reason the seller will see, then acts. */
  async function withNote(message: string, label: string, body: Record<string, unknown>) {
    const note = await dialog.prompt({ message, confirmLabel: label, minLength: 3 });
    if (note) void act({ ...body, note: note.slice(0, 180) });
  }

  function typeCard(row: ClientSellerType) {
    const base = { scope: "type", id: row.id };
    const waiting = row.status === "pending" || row.status === "under_review";
    const p = row.profile;
    return (
      <details key={row.id} open={waiting || row.removalRequested || row.changedSince} className="rounded-xl border border-[var(--line)] bg-white p-3">
        <summary className="cursor-pointer text-sm font-semibold">
          <span className="me-2">{t(`type.${row.type}.name`)}</span>
          <StatusPill status={row.status} label={t(`typeStatus.${row.status}`)} />{" "}
          {row.changedSince ? <StatusPill status="pending" label={t("changedSince")} /> : null}{" "}
          {row.removalRequested ? <StatusPill status="rejected" label={t("removalPending")} /> : null}
        </summary>
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {PROFILE_FIELDS.filter((f) => p[f]).map((f) => (
            <div key={f} className="border-b border-[var(--line)] py-1">
              <dt className="text-xs text-[var(--muted)]">{t(`field.${f}`)}</dt>
              <dd className="break-words">
                {f === "mapUrl" && p[f]!.startsWith("https://") ? (
                  <a href={p[f]} target="_blank" rel="noopener noreferrer" className="text-[var(--teal)] hover:underline">
                    {p[f]}
                  </a>
                ) : (
                  p[f]
                )}
              </dd>
            </div>
          ))}
          {p.categories?.length ? (
            <div className="border-b border-[var(--line)] py-1 sm:col-span-2">
              <dt className="text-xs text-[var(--muted)]">{t("categories")}</dt>
              <dd>{p.categories.map((id) => CATEGORIES.find((c) => c.id === id)?.name ?? id).join(", ")}</dd>
            </div>
          ) : null}
        </dl>
        <h4 className="mt-3 text-sm font-semibold">{t("group.documents")}</h4>
        {row.documents.length ? (
          <ul className="text-sm">
            {row.documents.map((d) => (
              <li key={d.id}>
                <a href={`/api/seller-documents/${d.id}`} target="_blank" rel="noopener" className="text-[var(--teal)] hover:underline">
                  {t(`doc.${d.kind}`)} · {d.fileName}
                </a>{" "}
                <span className="text-xs text-[var(--muted)]">{Math.ceil(d.size / 1024)} KB</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--muted)]">{t("noDocs")}</p>
        )}
        <h4 className="mt-3 text-sm font-semibold">{t("checksTitle")}</h4>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {CHECKS.map((c) => (
            <label key={c} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--teal)]"
                checked={Boolean(row.checks[c])}
                disabled={busy}
                onChange={(e) => void act({ ...base, action: "checks", checks: { [c]: e.target.checked } })}
              />
              {t(`check.${c}`)}
            </label>
          ))}
        </div>
        {row.adminNote ? (
          <p className="mt-2 text-sm text-[var(--sale)]">
            {t("noteFromSolangi")}: {row.adminNote}
          </p>
        ) : null}
        {row.status !== "draft" ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {row.status !== "approved" ? (
              <button type="button" className={primaryBtn} disabled={busy} onClick={() => void act({ ...base, action: "approve" })}>
                {t("approve")}
              </button>
            ) : null}
            {row.status === "pending" ? (
              <button type="button" className={ghostBtn} disabled={busy} onClick={() => void act({ ...base, action: "review" })}>
                {t("startReview")}
              </button>
            ) : null}
            {row.changedSince ? (
              <button type="button" className={ghostBtn} disabled={busy} onClick={() => void act({ ...base, action: "seen" })}>
                {t("changesOk")}
              </button>
            ) : null}
            {row.status !== "info_required" ? (
              <button type="button" className={ghostBtn} disabled={busy} onClick={() => void withNote(t("infoPrompt"), t("askInfo"), { ...base, action: "info" })}>
                {t("askInfo")}
              </button>
            ) : null}
            {row.status !== "rejected" ? (
              <button type="button" className={dangerBtn} disabled={busy} onClick={() => void withNote(t("rejectPrompt"), t("reject"), { ...base, action: "reject" })}>
                {t("reject")}
              </button>
            ) : null}
          </div>
        ) : null}
        {row.removalRequested ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-3 text-sm">
            <span className="me-auto">{t("removalAsk")}</span>
            <button type="button" className={ghostBtn} disabled={busy} onClick={() => void act({ ...base, action: "keep" })}>
              {t("keepType")}
            </button>
            <button
              type="button"
              className={dangerBtn}
              disabled={busy}
              onClick={async () => {
                const ok = await dialog.confirm({ title: t("removeTypeTitle"), message: t("removeTypeBody"), confirmLabel: t("removeType"), tone: "danger" });
                if (ok) void act({ ...base, action: "remove" });
              }}
            >
              {t("removeType")}
            </button>
          </div>
        ) : null}
      </details>
    );
  }

  return (
    <AdminShell title={t("adminTitle")} subtitle={t("adminSub")}>
      {error ? <p className="mb-4 text-sm text-[var(--sale)]">{error}</p> : null}
      <FilterTabs<View>
        value={view}
        onChange={setView}
        options={[
          { value: "waiting", label: t("viewWaiting") },
          { value: "all", label: t("viewAll") },
        ]}
      />
      {rows && !rows.length ? <EmptyState>{view === "waiting" ? t("noneWaiting") : t("noneAll")}</EmptyState> : null}
      <div className="grid gap-4">
        {rows?.map((s) => (
          <article key={s.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/50 p-4">
            <h2 className="font-semibold">{s.store?.name ?? s.name}</h2>
            <p className="mb-3 text-xs text-[var(--muted)]">
              {s.name} · {s.phone}
              {s.email ? ` · ${s.email}` : ""}
            </p>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{t("typesTitle")}</h3>
            <div className="grid gap-2">{s.types.map(typeCard)}</div>
            <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{t("modelsTitle")}</h3>
            <ul className="grid gap-2">
              {s.models.map((m) => {
                const base = { scope: "model", id: m.id };
                return (
                  <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-white p-3 text-sm">
                    <span className="font-semibold">{t(`model.${m.model}.name`)}</span>
                    <StatusPill status={m.status} label={t(`modelStatus.${m.status}`)} />
                    {m.adminNote ? <span className="text-xs text-[var(--sale)]">{m.adminNote}</span> : null}
                    <span className="ms-auto flex flex-wrap gap-2">
                      {m.status !== "approved" && m.status !== "inactive" ? (
                        <button type="button" className={primaryBtn} disabled={busy} onClick={() => void act({ ...base, action: "approve" })}>
                          {m.status === "suspended" ? t("reinstate") : t("approve")}
                        </button>
                      ) : null}
                      {m.status === "pending" ? (
                        <button type="button" className={dangerBtn} disabled={busy} onClick={() => void withNote(t("rejectPrompt"), t("reject"), { ...base, action: "reject" })}>
                          {t("reject")}
                        </button>
                      ) : null}
                      {m.status === "approved" ? (
                        <button type="button" className={dangerBtn} disabled={busy} onClick={() => void withNote(t("suspendModelPrompt"), t("suspend"), { ...base, action: "suspend" })}>
                          {t("suspend")}
                        </button>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            <BusinessHistory rows={s.history} />
          </article>
        ))}
      </div>
      <ModelCommissions />
    </AdminShell>
  );
}

type Rules = { rules: { model: ModelId; categoryId: string; commissionPct: number }[]; defaultCommissionPct: number };

/** Section C9: commission per marketplace model, for every category or for one. */
function ModelCommissions() {
  const t = useTranslations("Market");
  const toast = useToast();
  const [data, setData] = useState<Rules | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [values, setValues] = useState<Partial<Record<ModelId, string>>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiGet<Rules>("/api/admin/model-commissions").then(setData).catch(() => undefined);
  }, []);
  useEffect(() => {
    setValues(
      Object.fromEntries((data?.rules ?? []).filter((r) => r.categoryId === categoryId).map((r) => [r.model, String(r.commissionPct)])),
    );
  }, [data, categoryId]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const rates = Object.fromEntries(
        MODELS.map((m) => [m, values[m]?.trim() ? Math.max(0, Math.min(90, Math.round(Number(values[m]) || 0))) : null]),
      );
      setData(await apiSend<Rules>("PATCH", "/api/admin/model-commissions", { categoryId, rates }));
      toast.success(t("saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (!data) return null;
  const general = (m: ModelId) => data.rules.find((r) => r.model === m && r.categoryId === "")?.commissionPct;
  return (
    <form onSubmit={save} className="mt-10 border-t border-[var(--line)] pt-6">
      <h2 className="font-display text-lg font-semibold">{t("commissionTitle")}</h2>
      <p className="mb-3 max-w-[70ch] text-sm text-[var(--muted)]">{t("commissionBody")}</p>
      <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label={t("categories")} className={`${inputClass} mb-3`}>
        <option value="">{t("everyCategory")}</option>
        {CATEGORIES.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <div className="mb-3 grid gap-3 sm:grid-cols-5">
        {MODELS.map((m) => (
          <label key={m} className="grid gap-1 text-xs font-semibold">
            {t(`model.${m}.short`)} %
            <input
              type="number"
              min={0}
              max={90}
              value={values[m] ?? ""}
              placeholder={categoryId && general(m) != null ? String(general(m)) : "—"}
              onChange={(e) => setValues({ ...values, [m]: e.target.value })}
              className={inputClass}
            />
          </label>
        ))}
      </div>
      <button type="submit" className={primaryBtn} disabled={busy}>
        {t("saveChanges")}
      </button>
    </form>
  );
}
