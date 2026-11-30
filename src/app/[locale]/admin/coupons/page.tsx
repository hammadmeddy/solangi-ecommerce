import { setRequestLocale } from "next-intl/server";
import { AdminCoupons } from "@/components/admin/AdminCoupons";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminCoupons />;
}
