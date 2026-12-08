import { setRequestLocale } from "next-intl/server";
import { AdminPasswordReset } from "@/components/auth/AdminPasswordReset";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminPasswordReset />;
}
