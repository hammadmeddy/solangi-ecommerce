import { setRequestLocale } from "next-intl/server";
import { SellerSupport } from "@/components/seller/SellerSupport";

export default async function SellerSupportPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SellerSupport />;
}
