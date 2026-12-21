import { setRequestLocale } from "next-intl/server";
import { CustomerCoupons } from "@/components/customer/CustomerCoupons";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CustomerCoupons />;
}
