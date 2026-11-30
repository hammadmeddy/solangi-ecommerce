import { setRequestLocale } from "next-intl/server";
import { CustomerSupport } from "@/components/customer/CustomerSupport";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CustomerSupport />;
}
