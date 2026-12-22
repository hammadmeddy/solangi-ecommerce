import { setRequestLocale } from "next-intl/server";
import { SellerBusinessTypes } from "@/components/seller/SellerBusinessTypes";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SellerBusinessTypes />;
}
