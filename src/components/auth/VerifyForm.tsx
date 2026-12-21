"use client";

import { FormEvent, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/ui/Toaster";
import { AuthShell } from "./AuthShell";
import { AuthButton, AuthField } from "./AuthField";

/** Enter the emailed code: finishes a sign-up, or a sign-in with two-step sign-in on. */
export function VerifyForm() {
  const t = useTranslations("Auth");
  const { pending, completeVerify, resendCode, clearPending, ready } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (ready && !pending) router.replace("/auth/login");
  }, [ready, pending, router]);

  if (!pending) {
    return (
      <AuthShell title={t("verifyTitle")} subtitle={t("verifySide")}>
        <p className="text-sm text-[var(--muted)]">{t("verifyMissing")}</p>
        <Link href="/auth/login" className="mt-4 inline-flex font-semibold text-[var(--teal)]">
          {t("toLogin")}
        </Link>
      </AuthShell>
    );
  }
  const current = pending;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const result = await completeVerify(otp);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      toast.error(result.error);
      return;
    }
    setError("");
    toast.success(current.mode === "register" ? t("accountCreated") : t("signedIn"));
    router.push(current.next ?? "/account");
  }

  async function onResend() {
    setResending(true);
    const result = await resendCode();
    setResending(false);
    if (result.ok) toast.success(t("otpSent"), t("otpSentDetail"));
    else toast.error(result.error);
  }

  return (
    <AuthShell
      title={current.mode === "register" ? t("verifyTitle") : t("twoFactorTitle")}
      subtitle={t("verifySide")}
    >
      <p className="mb-4 text-sm text-[var(--muted)]">
        {t("verifySentEmail", { email: current.emailMasked ?? "" })}
      </p>
      {current.demoHint ? (
        <p className="mb-4 rounded-lg border border-[var(--line)] bg-[var(--mist)]/50 px-3 py-2 text-xs text-[var(--muted)]">
          {t("otpDemoHint", { code: current.demoHint })}
        </p>
      ) : null}
      <form className="grid gap-4" onSubmit={onSubmit}>
        <AuthField
          label={t("otp")}
          name="otp"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          maxLength={6}
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
          hint={t("otpHint")}
          required
        />
        {error ? (
          <p role="alert" className="text-sm text-[var(--sale)]">
            {error}
          </p>
        ) : null}
        <AuthButton type="submit" busy={busy}>
          {busy ? t("loading") : t("verifyCta")}
        </AuthButton>
        <AuthButton type="button" variant="ghost" busy={resending} onClick={() => void onResend()}>
          {t("resendCode")}
        </AuthButton>
        <button
          type="button"
          className="text-sm font-medium text-[var(--teal)] hover:underline"
          onClick={() => {
            clearPending();
            router.push(current.mode === "register" ? "/auth/register" : "/auth/login");
          }}
        >
          {current.mode === "register" ? t("editDetails") : t("backToSignIn")}
        </button>
      </form>
    </AuthShell>
  );
}
