import { setRequestLocale } from "next-intl/server";
import { SellerRank } from "@/components/seller/SellerRank";

export default async function SellerRankPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SellerRank />;
}
