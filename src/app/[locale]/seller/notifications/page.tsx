import { setRequestLocale } from "next-intl/server";
import { SellerNotifications } from "@/components/seller/SellerNotifications";

export default async function SellerNotificationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SellerNotifications />;
}
