import { setRequestLocale } from "next-intl/server";
import { SellerReturns } from "@/components/seller/SellerReturns";

export default async function SellerReturnsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SellerReturns />;
}
