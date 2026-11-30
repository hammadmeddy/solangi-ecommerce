import { setRequestLocale } from "next-intl/server";
import { AdminSupport } from "@/components/admin/AdminSupport";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminSupport />;
}
