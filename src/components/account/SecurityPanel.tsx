"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { KeyRound, Laptop, Mail, ShieldCheck, Smartphone } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/ui/Toaster";
import { PasswordField } from "@/components/auth/AuthField";
import { ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";

type Security = {
  phone: string;
  email: string | null;
  hasPassword: boolean;
  twoFactorEnabled: boolean;
  devices: { id: string; device: string; ip: string; signedInAt: string; lastSeenAt: string; current: boolean }[];
  logins: { at: string; detail: string; ip: string }[];
};

type Open = null | "password" | "phone" | "email" | "twoFactor";

function Card({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 rounded-xl border border-[var(--line)] bg-white/70 p-4">
      <h2 className="font-display flex items-center gap-2 text-lg font-semibold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, value, action }: { label: string; value: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] py-2 text-sm last:border-0">
      <span>
        <span className="block text-xs text-[var(--muted)]">{label}</span>
        <span className="font-medium" dir="ltr">
          {value}
        </span>
      </span>
      {action}
    </div>
  );
}

/**
 * Sign-in security for customers and sellers: password, mobile, email,
 * two-step sign-in, signed-in devices and sign-in history.
 */
export function SecurityPanel() {
  const t = useTranslations("Security");
  const ta = useTranslations("Auth");
  const toast = useToast();
  const { updateUser } = useAuth();
  const [data, setData] = useState<Security | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [value, setValue] = useState("");
  const [code, setCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const load = useCallback(() => {
    apiGet<Security>("/api/account/security")
      .then(setData)
      .catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  function openForm(which: Open) {
    setOpen(which);
    setCurrent("");
    setNext("");
    setConfirm("");
    setValue("");
    setCode("");
    setCodeSentTo(null);
    setHint(null);
  }

  async function run(body: Record<string, unknown>, success: string) {
    setBusy(true);
    try {
      const res = await apiPost<Record<string, unknown>>("/api/account/security", body);
      toast.success(success);
      return res;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function onPassword(e: FormEvent) {
    e.preventDefault();
    if (next.length < 8) return toast.error(ta("errorPasswordShort"));
    if (!/[A-Za-z]/.test(next) || !/\d/.test(next)) return toast.error(ta("errorPasswordMix"));
    if (next !== confirm) return toast.error(ta("errorPasswordMatch"));
    const ok = await run({ action: "password", current, password: next }, t("passwordSaved"));
    if (ok) {
      openForm(null);
      load();
    }
  }

  async function onPhone(e: FormEvent) {
    e.preventDefault();
    const res = await run({ action: "phone", phone: value, password: current }, t("phoneSaved"));
    if (res) {
      updateUser({ phone: String(res.phone) });
      openForm(null);
      load();
    }
  }

  async function onEmail(e: FormEvent) {
    e.preventDefault();
    if (!codeSentTo) {
      const res = await run({ action: "emailStart", email: value, password: current }, ta("otpSent"));
      if (res) {
        setCodeSentTo(String(res.emailMasked));
        setHint(res.hint ? String(res.hint) : null);
      }
      return;
    }
    const res = await run({ action: "emailConfirm", code }, t("emailSaved"));
    if (res) {
      updateUser({ email: String(res.email) });
      openForm(null);
      load();
    }
  }

  async function onTwoFactor(e: FormEvent) {
    e.preventDefault();
    const enabled = !data?.twoFactorEnabled;
    const res = await run({ action: "twoFactor", enabled, password: current }, enabled ? t("twoFactorOn") : t("twoFactorOff"));
    if (res) {
      openForm(null);
      load();
    }
  }

  async function revoke(id: string) {
    const res = await run({ action: "revoke", sessionId: id }, t("deviceSignedOut"));
    if (res) load();
  }

  async function signOutOthers() {
    setBusy(true);
    try {
      await apiPost("/api/account/logout-all", {});
      toast.success(t("othersSignedOut"));
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  const passwordInput = (label = t("currentPassword")) =>
    data?.hasPassword ? (
      <PasswordField
        label={label}
        name="current"
        autoComplete="current-password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        showLabel={ta("showPassword")}
        hideLabel={ta("hidePassword")}
        required
      />
    ) : null;

  const formButtons = (cta: string) => (
    <div className="flex flex-wrap gap-2">
      <button type="submit" disabled={busy} className={primaryBtn}>
        {cta}
      </button>
      <button type="button" className={ghostBtn} onClick={() => openForm(null)}>
        {t("cancel")}
      </button>
    </div>
  );

  if (!data) {
    return <p className="text-sm text-[var(--muted)]">{t("loading")}</p>;
  }

  return (
    <div className="grid gap-4">
      <Card title={t("signInTitle")} icon={<KeyRound size={18} aria-hidden />}>
        {!data.hasPassword ? <p className="rounded-lg bg-[var(--mist)]/60 px-3 py-2 text-sm">{t("noPasswordYet")}</p> : null}
        <Row
          label={t("mobile")}
          value={data.phone}
          action={
            <button type="button" className={ghostBtn} onClick={() => openForm(open === "phone" ? null : "phone")}>
              <Smartphone size={14} aria-hidden /> {t("change")}
            </button>
          }
        />
        {open === "phone" ? (
          <form className="grid max-w-md gap-3" onSubmit={onPhone}>
            <label className="grid gap-1 text-xs font-medium">
              {t("newMobile")}
              <input
                className={inputClass}
                type="tel"
                inputMode="tel"
                placeholder="03XXXXXXXXX"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
              />
            </label>
            {passwordInput()}
            <p className="text-xs text-[var(--muted)]">{t("mobileNote")}</p>
            {formButtons(t("saveMobile"))}
          </form>
        ) : null}

        <Row
          label={t("email")}
          value={data.email ?? t("noEmail")}
          action={
            <button type="button" className={ghostBtn} onClick={() => openForm(open === "email" ? null : "email")}>
              <Mail size={14} aria-hidden /> {data.email ? t("change") : t("add")}
            </button>
          }
        />
        {open === "email" ? (
          <form className="grid max-w-md gap-3" onSubmit={onEmail}>
            {!codeSentTo ? (
              <>
                <label className="grid gap-1 text-xs font-medium">
                  {t("newEmail")}
                  <input
                    className={inputClass}
                    type="email"
                    placeholder="you@example.com"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    required
                  />
                </label>
                {passwordInput()}
                {formButtons(t("sendCode"))}
              </>
            ) : (
              <>
                <p className="text-sm">{ta("verifySentEmail", { email: codeSentTo })}</p>
                {hint ? <p className="text-xs text-[var(--muted)]">{ta("otpDemoHint", { code: hint })}</p> : null}
                <label className="grid gap-1 text-xs font-medium">
                  {ta("otp")}
                  <input
                    className={inputClass}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    required
                  />
                </label>
                {formButtons(t("confirmEmail"))}
              </>
            )}
          </form>
        ) : null}

        <Row
          label={t("password")}
          value={data.hasPassword ? "••••••••" : t("notSet")}
          action={
            <button type="button" className={ghostBtn} onClick={() => openForm(open === "password" ? null : "password")}>
              <KeyRound size={14} aria-hidden /> {data.hasPassword ? t("change") : t("setPassword")}
            </button>
          }
        />
        {open === "password" ? (
          <form className="grid max-w-md gap-3" onSubmit={onPassword}>
            {passwordInput()}
            <PasswordField
              label={ta("newPassword")}
              name="new"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              hint={ta("passwordRule")}
              showLabel={ta("showPassword")}
              hideLabel={ta("hidePassword")}
              required
            />
            <PasswordField
              label={ta("confirmPassword")}
              name="confirm"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              showLabel={ta("showPassword")}
              hideLabel={ta("hidePassword")}
              required
            />
            <p className="text-xs text-[var(--muted)]">{t("passwordNote")}</p>
            {formButtons(t("savePassword"))}
          </form>
        ) : null}
      </Card>

      <Card title={t("twoFactorTitle")} icon={<ShieldCheck size={18} aria-hidden />}>
        <p className="text-sm text-[var(--muted)]">{t("twoFactorBody")}</p>
        <p className="text-sm font-medium">{data.twoFactorEnabled ? t("twoFactorIsOn") : t("twoFactorIsOff")}</p>
        {open === "twoFactor" ? (
          <form className="grid max-w-md gap-3" onSubmit={onTwoFactor}>
            {passwordInput(t("confirmWithPassword"))}
            {formButtons(data.twoFactorEnabled ? t("turnOff") : t("turnOn"))}
          </form>
        ) : (
          <button
            type="button"
            disabled={!data.hasPassword || (!data.email && !data.twoFactorEnabled)}
            className={`${ghostBtn} w-fit`}
            onClick={() => openForm("twoFactor")}
          >
            {data.twoFactorEnabled ? t("turnOff") : t("turnOn")}
          </button>
        )}
        {!data.hasPassword ? <p className="text-xs text-[var(--muted)]">{t("twoFactorNeedsPassword")}</p> : null}
      </Card>

      <Card title={t("devicesTitle")} icon={<Laptop size={18} aria-hidden />}>
        <p className="text-sm text-[var(--muted)]">{t("devicesBody")}</p>
        <ul className="grid gap-1">
          {data.devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] py-2 text-sm last:border-0">
              <span>
                <span className="font-medium">{d.device}</span>
                {d.current ? (
                  <span className="ms-2 rounded-full bg-[var(--mist)] px-2 py-0.5 text-[0.7rem] font-semibold text-[var(--teal)]">
                    {t("thisDevice")}
                  </span>
                ) : null}
                <span className="block text-xs text-[var(--muted)]">
                  {t("deviceMeta", {
                    signedIn: new Date(d.signedInAt).toLocaleString(),
                    lastSeen: new Date(d.lastSeenAt).toLocaleString(),
                  })}
                  {d.ip ? ` · ${d.ip}` : ""}
                </span>
              </span>
              {!d.current ? (
                <button type="button" disabled={busy} className={ghostBtn} onClick={() => void revoke(d.id)}>
                  {t("signOutDevice")}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        <button type="button" disabled={busy} className={`${ghostBtn} w-fit`} onClick={() => void signOutOthers()}>
          {t("signOutOthers")}
        </button>
      </Card>

      <Card title={t("historyTitle")} icon={<ShieldCheck size={18} aria-hidden />}>
        {data.logins.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">{t("historyEmpty")}</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {data.logins.map((l, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 border-b border-[var(--line)] py-1.5 last:border-0">
                <span>{l.detail || t("signedIn")}</span>
                <span className="text-xs text-[var(--muted)]">
                  {new Date(l.at).toLocaleString()}
                  {l.ip ? ` · ${l.ip}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
