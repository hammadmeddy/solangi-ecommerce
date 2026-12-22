import { setRequestLocale } from "next-intl/server";
import { CustomerMembership } from "@/components/customer/CustomerMembership";

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CustomerMembership />;
}
