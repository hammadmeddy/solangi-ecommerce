import { setRequestLocale } from "next-intl/server";
import { SellerMarketing } from "@/components/seller/SellerMarketing";

export default async function SellerMarketingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SellerMarketing />;
}
