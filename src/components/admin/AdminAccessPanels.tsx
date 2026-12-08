"use client";

import { FormEvent, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { apiGet, apiPost } from "@/lib/api-client";
import { useToast } from "@/components/ui/Toaster";
import { inputClass, primaryBtn } from "./AdminBits";

/** Admin Settings: set or change your own password. */
export function AdminOwnPassword() {
  const t = useTranslations("Admin");
  const toast = useToast();
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [form, setForm] = useState({ current: "", password: "", again: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiGet<{ hasPassword: boolean }>("/api/account/password")
      .then((d) => setHasPassword(d.hasPassword))
      .catch(() => undefined);
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (form.password !== form.again) {
      toast.error(t("passwordsDontMatch"));
      return;
    }
    setBusy(true);
    try {
      await apiPost("/api/account/password", {
        ...(hasPassword ? { current: form.current } : {}),
        password: form.password,
      });
      toast.success(t("passwordSet"), t("passwordOthersSignedOut"));
      setForm({ current: "", password: "", again: "" });
      setHasPassword(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (hasPassword == null) return null;
  return (
    <form className="mt-10 grid max-w-md gap-2 border-t border-[var(--line)] pt-6" onSubmit={save}>
      <h2 className="text-sm font-semibold">{t("ownPasswordTitle")}</h2>
      <p className="text-sm text-[var(--muted)]">{hasPassword ? t("ownPasswordBody") : t("ownPasswordNone")}</p>
      {hasPassword ? (
        <input
          type="password"
          autoComplete="current-password"
          required
          placeholder={t("currentPassword")}
          aria-label={t("currentPassword")}
          value={form.current}
          onChange={(e) => setForm({ ...form, current: e.target.value })}
          className={inputClass}
        />
      ) : null}
      <input
        type="password"
        autoComplete="new-password"
        required
        placeholder={t("newPassword")}
        aria-label={t("newPassword")}
        value={form.password}
        onChange={(e) => setForm({ ...form, password: e.target.value })}
        className={inputClass}
      />
      <input
        type="password"
        autoComplete="new-password"
        required
        placeholder={t("newPasswordAgain")}
        aria-label={t("newPasswordAgain")}
        value={form.again}
        onChange={(e) => setForm({ ...form, again: e.target.value })}
        className={inputClass}
      />
      <p className="text-xs text-[var(--muted)]">{t("passwordRule")}</p>
      <button type="submit" disabled={busy} className={`${primaryBtn} w-fit`}>
        {t("save")}
      </button>
    </form>
  );
}

/** People page: add another admin. They set their own password by email code. */
export function AdminAddAdmin({ onAdded }: { onAdded: () => void | Promise<void> }) {
  const t = useTranslations("Admin");
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "" });
  const [busy, setBusy] = useState(false);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiPost<{ email: { emailed: boolean } | null }>("/api/admin/users", {
        name: form.name.trim(),
        phone: form.phone.replace(/[\s-]/g, ""),
        email: form.email.trim(),
      });
      toast.success(t("adminAdded"), res.email?.emailed ? t("adminAddedEmailed") : t("adminAddedNoEmail"));
      setForm({ name: "", phone: "", email: "" });
      setOpen(false);
      await onAdded();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className={`${primaryBtn} mb-4`} onClick={() => setOpen(true)}>
        {t("addAdmin")}
      </button>
    );
  }
  return (
    <form onSubmit={add} className="mb-5 grid gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-4 sm:grid-cols-3">
      <h2 className="font-display text-lg font-semibold sm:col-span-3">{t("addAdmin")}</h2>
      <label className="grid gap-1 text-xs font-medium">
        {t("adminName")}
        <input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
      </label>
      <label className="grid gap-1 text-xs font-medium">
        {t("adminPhone")}
        <input required inputMode="tel" placeholder="03xxxxxxxxx" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
      </label>
      <label className="grid gap-1 text-xs font-medium">
        {t("adminEmail")}
        <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
      </label>
      <p className="text-xs text-[var(--muted)] sm:col-span-3">{t("addAdminHow")}</p>
      <div className="flex gap-2 sm:col-span-3">
        <button type="submit" disabled={busy} className={primaryBtn}>
          {t("addAdmin")}
        </button>
        <button type="button" className="rounded-full border border-[var(--line)] px-4 py-2 text-sm font-semibold" onClick={() => setOpen(false)}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
