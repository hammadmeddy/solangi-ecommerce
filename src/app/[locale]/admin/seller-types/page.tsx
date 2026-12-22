import { setRequestLocale } from "next-intl/server";
import { AdminSellerTypes } from "@/components/admin/AdminSellerTypes";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminSellerTypes />;
}
