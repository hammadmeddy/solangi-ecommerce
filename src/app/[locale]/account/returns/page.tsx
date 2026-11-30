import { setRequestLocale } from "next-intl/server";
import { CustomerReturns } from "@/components/customer/CustomerReturns";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CustomerReturns />;
}
