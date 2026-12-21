"use client";

import { FormEvent, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/ui/Toaster";
import { apiPost } from "@/lib/api-client";
import type { AuthUser } from "@/lib/auth";
import { AuthShell } from "./AuthShell";
import { AuthButton, AuthField, PasswordField } from "./AuthField";

/** Admins sign in with phone (or email) and password — no email code. */
export function AdminLoginForm() {
  const t = useTranslations("Admin");
  const ts = useTranslations("Auth");
  const ta = useTranslations("Auth");
  const { adoptUser, user, ready } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && user?.role === "admin") router.replace("/admin");
  }, [ready, user, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiPost<{ user: AuthUser }>("/api/auth/admin-login", {
        login: login.trim(),
        password,
      });
      adoptUser(res.user);
      router.replace("/admin");
    } catch (err) {
      const message = err instanceof Error && !err.message.includes(" failed (") ? err.message : t("loginFailed");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title={t("loginTitle")} subtitle={t("loginSidePassword")}>
      <form className="grid gap-4" onSubmit={onSubmit}>
        <AuthField
          label={t("loginIdLabel")}
          name="username"
          autoComplete="username"
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          hint={t("loginIdHint")}
          required
        />
        <PasswordField
          label={t("passwordLabel")}
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          showLabel={ts("showPassword")}
          hideLabel={ts("hidePassword")}
        />
        {error ? <p className="text-sm text-[var(--sale)]">{error}</p> : null}
        <AuthButton type="submit" busy={busy}>
          {busy ? ta("loading") : t("loginCta")}
        </AuthButton>
      </form>
      <p className="mt-4 flex flex-wrap justify-between gap-2 text-sm text-[var(--muted)]">
        <Link href="/auth/admin/reset" className="font-semibold text-[var(--teal)]">
          {t("setOrResetPassword")}
        </Link>
        <Link href="/auth/login" className="font-semibold text-[var(--teal)]">
          {ta("toLogin")}
        </Link>
      </p>
    </AuthShell>
  );
}
