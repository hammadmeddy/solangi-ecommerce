"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";

/** Bell with the unread count; checks again on each page change and every minute. */
export function NotificationBell({ className = "inline-flex" }: { className?: string }) {
  const t = useTranslations("Header");
  const { user } = useAuth();
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const signedIn = Boolean(user) && user?.role !== "admin";

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    const load = () =>
      fetch("/api/notifications", { credentials: "include", cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { unread?: number } | null) => {
          if (alive && d) setUnread(d.unread ?? 0);
        })
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 60_000);
    const onRead = () => void load();
    window.addEventListener("solangi:notifications-read", onRead);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("solangi:notifications-read", onRead);
    };
  }, [signedIn, pathname]);

  if (!signedIn) return null;

  return (
    <Link
      href="/account/notifications"
      className={`relative ${className} items-center rounded-full px-2.5 py-1.5 hover:bg-white/70`}
      aria-label={unread ? t("notificationsUnread", { count: unread }) : t("notifications")}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" strokeLinecap="round" />
      </svg>
      {unread ? (
        <span className="absolute -right-0.5 -top-0.5 grid h-[1.1rem] min-w-[1.1rem] place-items-center rounded-full bg-[var(--sale)] px-1 text-[0.65rem] font-bold text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
