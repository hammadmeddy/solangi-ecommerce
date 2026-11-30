import { setRequestLocale } from "next-intl/server";
import { AdminReturns } from "@/components/admin/AdminReturns";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminReturns />;
}
