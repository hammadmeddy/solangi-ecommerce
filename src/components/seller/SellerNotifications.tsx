"use client";

import { useTranslations } from "next-intl";
import { NotificationList } from "@/components/customer/CustomerNotifications";
import { SellerShell } from "./SellerShell";

export function SellerNotifications() {
  const to = useTranslations("Ops");
  return (
    <SellerShell title={to("alertsTitle")} subtitle={to("alertsSub")}>
      <NotificationList />
    </SellerShell>
  );
}
