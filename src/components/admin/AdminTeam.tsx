"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { UserRound } from "lucide-react";
import { useDialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toaster";
import { apiGet, apiSend } from "@/lib/api-client";
import { readFileAsDataUrl } from "@/lib/admin";
import type { ClientTeamMember, TeamGroup } from "@/lib/team";
import { AdminShell } from "./AdminShell";
import { dangerBtn, EmptyState, ghostBtn, inputClass, primaryBtn, StatusPill } from "./AdminBits";

type Form = {
  id?: string;
  name: string;
  title: string;
  grp: TeamGroup;
  bio: string;
  sortOrder: string;
  active: boolean;
  /** undefined = keep, null = remove, string = new data URL */
  photo?: string | null;
  preview: string | null;
};

const EMPTY: Form = { name: "", title: "", grp: "board", bio: "", sortOrder: "0", active: true, preview: null };

export function AdminTeam() {
  const t = useTranslations("Admin");
  const toast = useToast();
  const dialog = useDialog();
  const [members, setMembers] = useState<ClientTeamMember[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<{ members: ClientTeamMember[] }>("/api/admin/team");
      setMembers(res.members);
    } catch {
      toast.error(t("teamLoadFailed"));
      setMembers([]);
    }
  }, [t, toast]);
  useEffect(() => {
    void load();
  }, [load]);

  async function onPhoto(file: File | undefined) {
    if (!file || !form) return;
    if (!file.type.startsWith("image/")) return;
    if (file.size > 1_500_000) {
      toast.error(t("teamPhotoTooLarge"));
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    setForm({ ...form, photo: dataUrl, preview: dataUrl });
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    try {
      const body = {
        name: form.name,
        title: form.title,
        grp: form.grp,
        bio: form.bio,
        sortOrder: Number(form.sortOrder) || 0,
        active: form.active,
        ...(form.photo !== undefined ? { photo: form.photo } : {}),
      };
      if (form.id) await apiSend("PUT", `/api/admin/team/${encodeURIComponent(form.id)}`, body);
      else await apiSend("POST", "/api/admin/team", body);
      toast.success(t("teamSaved"));
      setForm(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("teamSaveFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(m: ClientTeamMember) {
    if (!(await dialog.confirm({ message: t("teamDeleteConfirm", { name: m.name }), tone: "danger" }))) return;
    try {
      await apiSend("DELETE", `/api/admin/team/${encodeURIComponent(m.id)}`);
      toast.success(t("teamDeleted"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("teamSaveFailed"));
    }
  }

  return (
    <AdminShell title={t("teamTitle")} subtitle={t("teamSub")}>
      {form ? (
        <form onSubmit={onSave} className="mb-8 grid max-w-2xl gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-5">
          <h2 className="font-display text-lg font-semibold">{form.id ? t("teamEdit") : t("teamAdd")}</h2>
          <div className="flex flex-wrap items-center gap-4">
            <span className="grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-[var(--mist)] text-[var(--muted)]">
              {form.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.preview} alt="" className="h-full w-full object-cover" />
              ) : (
                <UserRound size={32} aria-hidden />
              )}
            </span>
            <label className={`${ghostBtn} cursor-pointer`}>
              {form.preview ? t("teamChangePhoto") : t("teamAddPhoto")}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void onPhoto(e.target.files?.[0])} />
            </label>
            {form.preview ? (
              <button type="button" className={ghostBtn} onClick={() => setForm({ ...form, photo: null, preview: null })}>
                {t("teamRemovePhoto")}
              </button>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-medium">
              {t("teamName")}
              <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} />
            </label>
            <label className="grid gap-1 text-xs font-medium">
              {t("teamPosition")}
              <input
                className={inputClass}
                value={form.title}
                placeholder={t("teamPositionPh")}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
                maxLength={80}
              />
            </label>
            <label className="grid gap-1 text-xs font-medium">
              {t("teamGroup")}
              <select className={inputClass} value={form.grp} onChange={(e) => setForm({ ...form, grp: e.target.value as TeamGroup })}>
                <option value="board">{t("teamGroup_board")}</option>
                <option value="management">{t("teamGroup_management")}</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-medium">
              {t("teamOrder")}
              <input className={inputClass} type="number" min={0} max={999} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
            </label>
          </div>
          <label className="grid gap-1 text-xs font-medium">
            {t("teamBio")}
            <textarea className={inputClass} rows={3} maxLength={400} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
            {t("teamShow")}
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={primaryBtn}>
              {t("save")}
            </button>
            <button type="button" className={ghostBtn} onClick={() => setForm(null)}>
              {t("cancel")}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className={`${primaryBtn} mb-6`} onClick={() => setForm({ ...EMPTY })}>
          {t("teamAdd")}
        </button>
      )}

      <p className="mb-4 max-w-2xl text-sm text-[var(--muted)]">{t("teamHint")}</p>

      {members === null ? null : members.length === 0 ? (
        <EmptyState>{t("teamEmpty")}</EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {members.map((m) => (
            <li key={m.id} className="flex items-start gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-4">
              <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--mist)] text-[var(--muted)]">
                {m.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.photoUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <UserRound size={24} aria-hidden />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{m.name}</span>
                <span className="block text-sm text-[var(--muted)]">
                  {m.title} · {t(`teamGroup_${m.grp}`)} · #{m.sortOrder}
                </span>
                {!m.active ? <StatusPill status="inactive" label={t("teamHidden")} /> : null}
                <span className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={ghostBtn}
                    onClick={() =>
                      setForm({
                        id: m.id,
                        name: m.name,
                        title: m.title,
                        grp: m.grp,
                        bio: m.bio,
                        sortOrder: String(m.sortOrder),
                        active: m.active,
                        preview: m.photoUrl,
                      })
                    }
                  >
                    {t("edit")}
                  </button>
                  <button type="button" className={dangerBtn} onClick={() => void onDelete(m)}>
                    {t("delete")}
                  </button>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
