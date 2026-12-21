"use client";

import { FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/ui/Toaster";
import { ACCOUNT_HOME, parseAccountType, type AccountType } from "@/lib/account-types";
import { AuthShell } from "./AuthShell";
import { AuthButton, AuthField, PasswordField } from "./AuthField";
import { AccountTypeTabs } from "./AccountTypeTabs";

export function LoginForm() {
  const t = useTranslations("Auth");
  const { signIn, user, ready } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const toast = useToast();
  const [type, setType] = useState<AccountType>(() => parseAccountType(search.get("as")));
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // Already signed in (and not because of this form): open the chosen panel.
    if (ready && user && !done) router.replace(ACCOUNT_HOME[type]);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (login.trim().length < 3) {
      setError(t("errorLogin"));
      return;
    }
    if (!password) {
      setError(t("errorPasswordEmpty"));
      return;
    }
    setError("");
    setBusy(true);
    const next = ACCOUNT_HOME[type];
    const result = await signIn({ login, password, remember, next });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      toast.error(result.error);
      return;
    }
    setDone(true);
    if ("twoFactor" in result) {
      toast.success(t("otpSent"), t("otpSentDetail"));
      router.push("/auth/verify");
      return;
    }
    toast.success(t("signedIn"));
    // Admins who used this page by mistake still land in the admin panel.
    router.push(result.user.role === "admin" ? "/admin" : next);
  }

  return (
    <AuthShell title={t("loginTitle")} subtitle={t("loginSide")}>
      <form className="grid gap-4" onSubmit={onSubmit} noValidate>
        <AccountTypeTabs value={type} onChange={setType} />
        <AuthField
          label={t("loginId")}
          name="login"
          autoComplete="username"
          placeholder={t("loginIdPlaceholder")}
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          hint={t("loginIdHint")}
          required
        />
        <PasswordField
          label={t("password")}
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          showLabel={t("showPassword")}
          hideLabel={t("hidePassword")}
          required
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <label className="inline-flex items-center gap-2 text-[var(--ink)]">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="h-4 w-4 accent-[var(--teal)]"
            />
            {t("rememberMe")}
          </label>
          <Link href="/auth/forgot" className="font-medium text-[var(--teal)] hover:underline">
            {t("forgot")}
          </Link>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-[var(--sale)]">
            {error}
          </p>
        ) : null}
        <AuthButton type="submit" busy={busy}>
          {busy ? t("loading") : t("signInCta")}
        </AuthButton>
      </form>
      <p className="mt-4 text-sm text-[var(--muted)]">
        {t("noAccount")}{" "}
        <Link
          href={type === "customer" ? "/auth/register" : `/auth/register?as=${type}`}
          className="font-semibold text-[var(--teal)] hover:underline"
        >
          {t("toRegister")}
        </Link>
      </p>
      <p className="mt-2 text-xs text-[var(--muted)]">{t("oldAccountNote")}</p>
    </AuthShell>
  );
}
