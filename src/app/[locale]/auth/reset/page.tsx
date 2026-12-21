import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { ResetForm } from "@/components/auth/ResetForm";

export default async function ResetPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<div className="wrap py-16 text-[var(--muted)]">Loading…</div>}>
      <ResetForm />
    </Suspense>
  );
}
