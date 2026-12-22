"use client";

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/components/providers/AuthProvider";
import { useCustomer } from "@/components/providers/CustomerProvider";
import { AuthButton, AuthField } from "@/components/auth/AuthField";
import { EmptyState, ghostBtn } from "@/components/admin/AdminBits";
import { Avatar } from "@/components/ui/Avatar";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { useToast } from "@/components/ui/Toaster";
import { apiSend } from "@/lib/api-client";
import { squarePhoto } from "@/lib/read-file";
import { useApi } from "@/lib/use-api";
import { CustomerShell } from "./CustomerShell";

type Extra = { accountId: string; occupation: string; gender: string; birthDate: string; cnic: string };

export const fieldClass =
  "rounded-xl border border-[var(--line)] bg-[var(--cream)] px-3.5 py-3 outline-none transition focus:border-[var(--teal)] focus:bg-white";

export function CustomerProfile() {
  const t = useTranslations("Customer");
  const { user } = useAuth();
  const { data, failed } = useApi<{ profile: Extra }>("/api/account/profile");
  if (!user) return null;
  return (
    <CustomerShell title={t("profileTitle")} subtitle={t("profileSub")}>
      {data ? <ProfileForm extra={data.profile} /> : failed ? <EmptyState>{t("loadFailed")}</EmptyState> : <PremiumLoader variant="panel" label={t("loading")} />}
    </CustomerShell>
  );
}

function ProfileForm({ extra }: { extra: Extra }) {
  const t = useTranslations("Customer");
  const tm = useTranslations("Member");
  const ta = useTranslations("Admin");
  const { user, updateUser } = useAuth();
  const { email, city, saveProfile } = useCustomer();
  const toast = useToast();
  const [f, setF] = useState({ name: "", city: "", occupation: extra.occupation, gender: extra.gender, birthDate: extra.birthDate, cnic: extra.cnic });
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const userName = user?.name ?? "";

  useEffect(() => setF((cur) => ({ ...cur, name: userName, city })), [userName, city]);

  if (!user) return null;
  const fail = (err: unknown) => toast.error(err instanceof Error ? err.message : t("saveFailed"));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await saveProfile({ ...f, name: f.name.trim(), city: f.city.trim(), occupation: f.occupation.trim(), cnic: f.cnic.trim() });
      // Shown the way it was saved: 12345-1234567-1
      setF((cur) => ({ ...cur, cnic: cur.cnic.replace(/\D/g, "").replace(/^(\d{5})(\d{7})(\d)$/, "$1-$2-$3") }));
      toast.success(t("saved"));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoBusy(true);
    try {
      const imageDataUrl = await squarePhoto(file).catch(() => {
        throw new Error(tm("photoBad"));
      });
      const res = await apiSend<{ avatarAt: number }>("PUT", "/api/account/avatar", { imageDataUrl });
      updateUser({ avatarAt: res.avatarAt });
      toast.success(t("saved"));
    } catch (err) {
      fail(err);
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    try {
      await apiSend("DELETE", "/api/account/avatar");
      updateUser({ avatarAt: undefined });
    } catch (err) {
      fail(err);
    } finally {
      setPhotoBusy(false);
    }
  }

  const roleKey = user.role === "seller" ? "roleSeller" : user.role === "admin" ? "roleAdmin" : "roleCustomer";

  return (
    <div className="grid max-w-2xl gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar name={user.name} at={user.avatarAt} size={84} />
        <div className="grid gap-2">
          <p className="text-sm">
            {tm("accountId")}: <strong dir="ltr">{extra.accountId}</strong>
            <span className="block text-xs text-[var(--muted)]">
              {tm("accountIdHint")} · {t("roleLabel")}: {ta(roleKey)}
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <input ref={picker} type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e)} aria-label={tm("photoAdd")} />
            <button type="button" disabled={photoBusy} className={ghostBtn} onClick={() => picker.current?.click()}>
              {user.avatarAt ? tm("photoChange") : tm("photoAdd")}
            </button>
            {user.avatarAt ? (
              <button type="button" disabled={photoBusy} className={ghostBtn} onClick={() => void removePhoto()}>
                {tm("photoRemove")}
              </button>
            ) : null}
          </div>
          <p className="text-xs text-[var(--muted)]">{tm("photoHint")}</p>
        </div>
      </div>

      <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
        <AuthField label={t("fullName")} name="name" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <AuthField label={tm("occupation")} name="occupation" value={f.occupation} maxLength={80} placeholder={tm("occupationPh")} onChange={(e) => setF({ ...f, occupation: e.target.value })} />
        <AuthField label={tm("gender")}>
          <select value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })} className={fieldClass}>
            <option value="">{tm("notSaid")}</option>
            {(["male", "female", "other"] as const).map((g) => (
              <option key={g} value={g}>
                {tm(`genders.${g}`)}
              </option>
            ))}
          </select>
        </AuthField>
        <AuthField label={tm("birthDate")} name="birthDate" type="date" min="1900-01-01" max={new Date().toISOString().slice(0, 10)} value={f.birthDate} onChange={(e) => setF({ ...f, birthDate: e.target.value })} />
        <AuthField label={tm("cnic")} name="cnic" inputMode="numeric" maxLength={15} placeholder="12345-1234567-1" value={f.cnic} onChange={(e) => setF({ ...f, cnic: e.target.value })} hint={tm("cnicHint")} />
        <AuthField label={t("city")} name="city" value={f.city} maxLength={60} onChange={(e) => setF({ ...f, city: e.target.value })} />
        <AuthField label={t("phone")} name="phone" value={user.phone} readOnly disabled hint={t("phoneLocked")} />
        <AuthField label={t("email")} name="email" type="email" value={email} readOnly disabled hint={t("emailLocked")} />
        <div className="max-w-xs sm:col-span-2">
          <AuthButton type="submit" busy={busy}>
            {t("saveProfile")}
          </AuthButton>
        </div>
      </form>
    </div>
  );
}
