"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { apiGet, apiPost, apiSend } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/ui/Toaster";
import { dangerBtn, ghostBtn, inputClass } from "@/components/admin/AdminBits";
import { CustomerShell } from "./CustomerShell";

type Settings = { locale: "en" | "ur"; emailOrderUpdates: boolean; emailOffers: boolean };
type Activity = { id: string; action: string; detail: string; ip: string; createdAt: string };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 rounded-xl border border-[var(--line)] bg-white/70 p-4">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 accent-[var(--teal)]"
      />
      <span>
        <span className="font-medium">{label}</span>
        <br />
        <span className="text-xs text-[var(--muted)]">{hint}</span>
      </span>
    </label>
  );
}

export function CustomerSettings() {
  const t = useTranslations("Settings");
  const { user, signOut } = useAuth();
  const toast = useToast();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  useEffect(() => {
    apiGet<{ settings: Settings }>("/api/account/settings")
      .then((d) => setSettings(d.settings))
      .catch(() => undefined);
    apiGet<{ activity: Activity[] }>("/api/account/activity")
      .then((d) => setActivity(d.activity))
      .catch(() => undefined);
  }, []);

  async function save(patch: Partial<Settings>) {
    if (!settings) return;
    const prev = settings;
    setSettings({ ...settings, ...patch });
    try {
      const d = await apiSend<{ settings: Settings }>("PATCH", "/api/account/settings", patch);
      setSettings(d.settings);
      toast.success(t("saved"));
      if (patch.locale && patch.locale !== locale) router.replace(pathname, { locale: patch.locale });
    } catch (err) {
      setSettings(prev);
      toast.error(err instanceof Error ? err.message : t("failed"));
    }
  }

  async function signOutOthers() {
    setBusy(true);
    try {
      await apiPost("/api/account/logout-all", {});
      toast.success(t("signedOutOthers"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (confirmText !== "DELETE") return;
    setBusy(true);
    try {
      await apiPost("/api/account/delete", { confirm: "DELETE" });
      toast.success(t("deleted"));
      await signOut();
      router.replace("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
      setBusy(false);
    }
  }

  return (
    <CustomerShell title={t("title")} subtitle={t("sub")}>
      <div className="grid gap-4">
        <Section title={t("languageTitle")}>
          <label className="grid max-w-xs gap-1 text-xs font-medium">
            {t("languageLabel")}
            <select
              value={settings?.locale ?? locale}
              disabled={!settings}
              onChange={(e) => void save({ locale: e.target.value as Settings["locale"] })}
              className={inputClass}
            >
              <option value="en">English</option>
              <option value="ur">اردو</option>
            </select>
          </label>
        </Section>

        <Section title={t("emailTitle")}>
          <Toggle
            label={t("emailOrders")}
            hint={t("emailOrdersHint")}
            checked={settings?.emailOrderUpdates ?? true}
            disabled={!settings}
            onChange={(v) => void save({ emailOrderUpdates: v })}
          />
          <Toggle
            label={t("emailOffers")}
            hint={t("emailOffersHint")}
            checked={settings?.emailOffers ?? false}
            disabled={!settings}
            onChange={(v) => void save({ emailOffers: v })}
          />
          {!user?.email ? <p className="text-xs text-[var(--sale)]">{t("noEmail")}</p> : null}
        </Section>

        <Section title={t("securityTitle")}>
          <p className="text-sm text-[var(--muted)]">{t("securityBody")}</p>
          <button type="button" disabled={busy} className={`${ghostBtn} w-fit`} onClick={() => void signOutOthers()}>
            {t("signOutOthers")}
          </button>
        </Section>

        <Section title={t("activityTitle")}>
          {activity.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">{t("activityEmpty")}</p>
          ) : (
            <ul className="grid max-h-80 gap-1 overflow-y-auto text-sm">
              {activity.map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 border-b border-[var(--line)] py-1.5 last:border-0">
                  <span>
                    {t(`action.${a.action}`)}
                    {a.detail ? <span className="text-[var(--muted)]"> · {a.detail}</span> : null}
                  </span>
                  <span className="text-xs text-[var(--muted)]">{new Date(a.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={t("deleteTitle")}>
          <p className="text-sm text-[var(--muted)]">{t("deleteBody")}</p>
          {user?.role === "customer" ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={t("deletePlaceholder")}
                className={`${inputClass} w-40`}
                aria-label={t("deletePlaceholder")}
              />
              <button
                type="button"
                disabled={busy || confirmText !== "DELETE"}
                className={dangerBtn}
                onClick={() => void deleteAccount()}
              >
                {t("deleteButton")}
              </button>
            </div>
          ) : (
            <p className="text-xs text-[var(--muted)]">{t("deleteNotCustomer")}</p>
          )}
        </Section>
      </div>
    </CustomerShell>
  );
}
