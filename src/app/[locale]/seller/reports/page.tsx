import { setRequestLocale } from "next-intl/server";
import { SellerReports } from "@/components/seller/SellerReports";

export default async function SellerReportsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SellerReports />;
}
