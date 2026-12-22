import { setRequestLocale } from "next-intl/server";
import { AdminSellerRanks } from "@/components/admin/AdminSellerRanks";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminSellerRanks />;
}
