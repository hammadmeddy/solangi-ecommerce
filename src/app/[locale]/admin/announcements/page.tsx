import { setRequestLocale } from "next-intl/server";
import { AdminAnnouncements } from "@/components/admin/AdminAnnouncements";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminAnnouncements />;
}
