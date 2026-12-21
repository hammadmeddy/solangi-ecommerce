"use client";

import { FormEvent, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiPost } from "@/lib/api-client";

export function NewsletterForm() {
  const t = useTranslations("Footer");
  const locale = useLocale();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setState("busy");
    setError("");
    try {
      await apiPost("/api/newsletter", { email: email.trim(), locale });
      setState("done");
      setEmail("");
    } catch (err) {
      setState("error");
      setError(err instanceof Error ? err.message : t("subscribeFailed"));
    }
  }

  return (
    <div className="grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-5 md:grid-cols-[1fr_minmax(0,26rem)] md:items-center">
      <div>
        <h3 className="font-display text-xl font-semibold text-[var(--cream)]">{t("subscribeTitle")}</h3>
        <p className="mt-1 text-sm">{t("subscribeBody")}</p>
      </div>
      {state === "done" ? (
        <p role="status" className="text-sm font-medium text-[var(--gold-light)]">
          {t("subscribed")}
        </p>
      ) : (
        <form onSubmit={onSubmit} className="grid gap-2">
          <div className="flex gap-2">
            <label htmlFor="newsletter-email" className="sr-only">
              {t("subscribeEmail")}
            </label>
            <input
              id="newsletter-email"
              type="email"
              required
              maxLength={160}
              autoComplete="email"
              placeholder={t("subscribeEmail")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-w-0 flex-1 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/50 focus:border-[var(--gold-light)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={state === "busy"}
              className="shrink-0 rounded-full bg-[var(--gold)] px-5 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--gold-light)] disabled:opacity-60"
            >
              {t("subscribeCta")}
            </button>
          </div>
          {state === "error" ? (
            <p role="alert" className="text-xs text-[#ffb4a8]">
              {error}
            </p>
          ) : (
            <p className="text-[0.7rem] text-white/50">{t("subscribeNote")}</p>
          )}
        </form>
      )}
    </div>
  );
}
