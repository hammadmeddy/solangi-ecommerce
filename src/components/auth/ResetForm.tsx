"use client";

import { FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { apiGet, apiPost } from "@/lib/api-client";
import { useToast } from "@/components/ui/Toaster";
import { AuthShell } from "./AuthShell";
import { AuthButton, PasswordField } from "./AuthField";

/** Opened from the "Forgot password" email: choose a new password. */
export function ResetForm() {
  const t = useTranslations("Auth");
  const search = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const token = search.get("token") ?? "";
  const [state, setState] = useState<"checking" | "valid" | "invalid">("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setState("invalid");
      return;
    }
    apiGet<{ valid: boolean }>(`/api/auth/reset?token=${encodeURIComponent(token)}`)
      .then((r) => setState(r.valid ? "valid" : "invalid"))
      .catch(() => setState("invalid"));
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError(t("errorPasswordShort"));
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return setError(t("errorPasswordMix"));
    if (password !== confirm) return setError(t("errorPasswordMatch"));
    setError("");
    setBusy(true);
    try {
      await apiPost("/api/auth/reset", { token, password });
      toast.success(t("resetDone"), t("resetDoneDetail"));
      router.replace("/auth/login");
    } catch (err) {
      const message = err instanceof Error ? err.message : t("errorGeneric");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title={t("resetTitle")} subtitle={t("forgotSide")}>
      {state === "checking" ? (
        <p className="text-sm text-[var(--muted)]">{t("loading")}</p>
      ) : state === "invalid" ? (
        <div className="grid gap-4 text-sm">
          <p className="text-[var(--ink)]">{t("resetInvalid")}</p>
          <Link href="/auth/forgot" className="font-semibold text-[var(--teal)] hover:underline">
            {t("resetAskAgain")}
          </Link>
        </div>
      ) : (
        <form className="grid gap-4" onSubmit={onSubmit} noValidate>
          <PasswordField
            label={t("newPassword")}
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={t("passwordRule")}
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
            {busy ? t("loading") : t("resetCta")}
          </AuthButton>
          <p className="text-xs text-[var(--muted)]">{t("resetSignsOut")}</p>
        </form>
      )}
    </AuthShell>
  );
}
