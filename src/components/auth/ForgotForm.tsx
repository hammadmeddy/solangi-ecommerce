"use client";

import { FormEvent, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MailCheck } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { apiPost } from "@/lib/api-client";
import { useToast } from "@/components/ui/Toaster";
import { AuthShell } from "./AuthShell";
import { AuthButton, AuthField } from "./AuthField";

/** Forgot password: email only. A link to set a new password is emailed. */
export function ForgotForm() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [demoLink, setDemoLink] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t("errorEmail"));
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await apiPost<{ ok: true; demoLink?: string }>("/api/auth/forgot", {
        email: email.trim(),
        locale,
      });
      setDemoLink(res.demoLink ?? null);
      setSent(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : t("errorGeneric");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title={t("forgotTitle")} subtitle={t("forgotSide")}>
      {sent ? (
        <div className="grid gap-4 text-sm">
          <MailCheck size={36} className="text-[var(--teal)]" aria-hidden />
          <p className="text-[var(--ink)]">{t("forgotSent", { email: email.trim() })}</p>
          <p className="text-[var(--muted)]">{t("forgotSentHint")}</p>
          {demoLink ? (
            <p className="break-all rounded-lg border border-[var(--line)] bg-[var(--mist)]/50 px-3 py-2 text-xs text-[var(--muted)]">
              {t("forgotDemoLink")}{" "}
              <a href={demoLink} className="text-[var(--teal)] underline">
                {demoLink}
              </a>
            </p>
          ) : null}
          <AuthButton type="button" variant="ghost" onClick={() => setSent(false)}>
            {t("forgotTryAgain")}
          </AuthButton>
        </div>
      ) : (
        <form className="grid gap-4" onSubmit={onSubmit} noValidate>
          <AuthField
            label={t("email")}
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            hint={t("forgotHint")}
            required
          />
          {error ? (
            <p role="alert" className="text-sm text-[var(--sale)]">
              {error}
            </p>
          ) : null}
          <AuthButton type="submit" busy={busy}>
            {busy ? t("loading") : t("sendResetLink")}
          </AuthButton>
        </form>
      )}
      <p className="mt-4 text-sm">
        <Link href="/auth/login" className="font-semibold text-[var(--teal)] hover:underline">
          {t("backToSignIn")}
        </Link>
      </p>
    </AuthShell>
  );
}
