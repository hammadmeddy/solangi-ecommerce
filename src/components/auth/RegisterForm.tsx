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

/** Same rule as the server: 8+ characters with a letter and a number. */
function passwordIssue(pw: string): "short" | "mix" | null {
  if (pw.length < 8) return "short";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "mix";
  return null;
}

export function RegisterForm() {
  const t = useTranslations("Auth");
  const { register, user, ready } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const toast = useToast();
  // ?role=seller is the older link from the footer and emails.
  const [type, setType] = useState<AccountType>(() =>
    parseAccountType(search.get("as") ?? search.get("role")),
  );
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && user) router.replace(ACCOUNT_HOME[type]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user]);

  function fail(message: string) {
    setError(message);
    toast.error(message);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return fail(t("errorName"));
    if (phone.replace(/[\s\-+]/g, "").length < 10) return fail(t("errorPhone"));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return fail(t("errorEmail"));
    const issue = passwordIssue(password);
    if (issue) return fail(t(issue === "short" ? "errorPasswordShort" : "errorPasswordMix"));
    if (password !== confirm) return fail(t("errorPasswordMatch"));
    setError("");
    setBusy(true);
    const result = await register({ name, phone, email, password, next: ACCOUNT_HOME[type] });
    setBusy(false);
    if (!result.ok) return fail(result.error);
    toast.success(t("otpSent"), t("otpSentDetail"));
    router.push("/auth/verify");
  }

  const issue = password ? passwordIssue(password) : null;

  return (
    <AuthShell title={t("registerTitle")} subtitle={t("registerSide")}>
      <form className="grid gap-4" onSubmit={onSubmit} noValidate>
        <AccountTypeTabs value={type} onChange={setType} />
        <AuthField
          label={t("fullName")}
          name="name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <AuthField
          label={t("phone")}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="03XXXXXXXXX"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          hint={t("phoneHint")}
          required
        />
        <AuthField
          label={t("email")}
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          hint={t("emailVerifyHint")}
          required
        />
        <PasswordField
          label={t("password")}
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={issue ? t(issue === "short" ? "errorPasswordShort" : "errorPasswordMix") : t("passwordRule")}
          showLabel={t("showPassword")}
          hideLabel={t("hidePassword")}
          required
        />
        <PasswordField
          label={t("confirmPassword")}
          name="confirm"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          hint={confirm && confirm !== password ? t("errorPasswordMatch") : undefined}
          showLabel={t("showPassword")}
          hideLabel={t("hidePassword")}
          required
        />
        {error ? (
          <p role="alert" className="text-sm text-[var(--sale)]">
            {error}
          </p>
        ) : null}
        <AuthButton type="submit" busy={busy}>
          {busy ? t("loading") : t("createAccount")}
        </AuthButton>
        <p className="text-xs text-[var(--muted)]">
          {t.rich("agreeTerms", {
            terms: (chunks) => (
              <Link href="/help/terms" className="underline">
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link href="/help/privacy" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </form>
      <p className="mt-4 text-sm text-[var(--muted)]">
        {t("haveAccount")}{" "}
        <Link
          href={type === "customer" ? "/auth/login" : `/auth/login?as=${type}`}
          className="font-semibold text-[var(--teal)] hover:underline"
        >
          {t("toLogin")}
        </Link>
      </p>
    </AuthShell>
  );
}
