import { setRequestLocale } from "next-intl/server";
import { AdminReports } from "@/components/admin/AdminReports";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminReports />;
}
