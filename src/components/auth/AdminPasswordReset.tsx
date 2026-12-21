"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/ui/Toaster";
import { apiPost } from "@/lib/api-client";
import type { AuthUser } from "@/lib/auth";
import { AuthShell } from "./AuthShell";
import { AuthButton, AuthField, PasswordField } from "./AuthField";

/**
 * First-time password setup and forgotten passwords for admins: a code goes
 * to the email saved on the admin account, then the admin picks a password.
 */
export function AdminPasswordReset() {
  const t = useTranslations("Admin");
  const ts = useTranslations("Auth");
  const ta = useTranslations("Auth");
  const { adoptUser } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState<"ask" | "confirm">("ask");
  const [login, setLogin] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function fail(err: unknown, fallback: string) {
    const message = err instanceof Error && !err.message.includes(" failed (") ? err.message : fallback;
    setError(message);
    toast.error(message);
  }

  async function ask(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiPost<{ emailMasked: string | null }>("/api/auth/admin-reset", {
        action: "request",
        login: login.trim(),
      });
      setSentTo(res.emailMasked);
      setStep("confirm");
    } catch (err) {
      fail(err, t("resetFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (password !== again) {
      setError(t("passwordsDontMatch"));
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await apiPost<{ user: AuthUser }>("/api/auth/admin-reset", {
        action: "confirm",
        login: login.trim(),
        code: code.replace(/\s/g, ""),
        password,
      });
      adoptUser(res.user);
      toast.success(t("passwordSet"));
      router.replace("/admin");
    } catch (err) {
      fail(err, t("resetFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title={t("passwordResetTitle")} subtitle={t("resetSide")}>
      {step === "ask" ? (
        <form className="grid gap-4" onSubmit={ask}>
          <AuthField
            label={t("loginIdLabel")}
            name="username"
            autoComplete="username"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            hint={t("resetIdHint")}
            required
          />
          {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
          <AuthButton type="submit" busy={busy}>
            {busy ? ta("loading") : t("resetSendCode")}
          </AuthButton>
        </form>
      ) : (
        <form className="grid gap-4" onSubmit={confirm}>
          <p className="text-sm text-[var(--muted)]">
            {sentTo ? t("resetSentTo", { email: sentTo }) : t("resetSentGeneric")}
          </p>
          <AuthField
            label={t("resetCode")}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
          <PasswordField
            label={t("newPassword")}
            name="new-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={t("passwordRule")}
            required
            showLabel={ts("showPassword")}
            hideLabel={ts("hidePassword")}
          />
          <PasswordField
            label={t("newPasswordAgain")}
            name="new-password-again"
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
            required
            showLabel={ts("showPassword")}
            hideLabel={ts("hidePassword")}
          />
          {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
          <AuthButton type="submit" busy={busy}>
            {busy ? ta("loading") : t("resetSave")}
          </AuthButton>
          <button type="button" className="text-left text-sm font-semibold text-[var(--teal)]" onClick={() => setStep("ask")}>
            {t("resetAgain")}
          </button>
        </form>
      )}
      <p className="mt-4 text-sm">
        <Link href="/auth/admin" className="font-semibold text-[var(--teal)]">
          ← {t("backToAdminLogin")}
        </Link>
      </p>
    </AuthShell>
  );
}
