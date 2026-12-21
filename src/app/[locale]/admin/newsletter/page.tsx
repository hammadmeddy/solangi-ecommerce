import { setRequestLocale } from "next-intl/server";
import { AdminNewsletter } from "@/components/admin/AdminNewsletter";

export default async function AdminNewsletterPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminNewsletter />;
}
