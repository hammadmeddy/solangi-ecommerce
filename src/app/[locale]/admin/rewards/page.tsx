import { setRequestLocale } from "next-intl/server";
import { AdminRewards } from "@/components/admin/AdminRewards";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminRewards />;
}
