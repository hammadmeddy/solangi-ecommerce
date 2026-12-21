import { setRequestLocale } from "next-intl/server";
import { AdminTeam } from "@/components/admin/AdminTeam";

export default async function AdminTeamPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminTeam />;
}
