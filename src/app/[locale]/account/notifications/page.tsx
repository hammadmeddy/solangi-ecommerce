import { setRequestLocale } from "next-intl/server";
import { CustomerNotifications } from "@/components/customer/CustomerNotifications";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CustomerNotifications />;
}
