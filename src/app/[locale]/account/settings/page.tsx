import { setRequestLocale } from "next-intl/server";
import { CustomerSettings } from "@/components/customer/CustomerSettings";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CustomerSettings />;
}
