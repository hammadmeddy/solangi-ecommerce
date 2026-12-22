"use client";

import { useEffect, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { SellerApplyGate } from "./SellerApplyGate";

const NAV = [
  { href: "/seller" as const, key: "navDashboard" as const },
  { href: "/seller/store" as const, key: "navStore" as const },
  { href: "/seller/business" as const, key: "navBusiness" as const },
  { href: "/seller/models" as const, key: "navModels" as const },
  { href: "/seller/listings" as const, key: "navListings" as const },
  { href: "/seller/orders" as const, key: "navOrders" as const },
  { href: "/seller/returns" as const, key: "navReturns" as const },
  { href: "/seller/earnings" as const, key: "navEarnings" as const },
  { href: "/seller/reports" as const, key: "navReports" as const },
  { href: "/seller/rank" as const, key: "navRank" as const },
  { href: "/seller/marketing" as const, key: "navMarketing" as const },
  { href: "/seller/notifications" as const, key: "navNotifications" as const },
  { href: "/seller/support" as const, key: "navSupport" as const },
  { href: "/seller/settings" as const, key: "navSettings" as const },
];

export function SellerShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const t = useTranslations("Seller");
  const ta = useTranslations("Auth");
  const { user, ready, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (ready && !user) router.replace("/auth/login");
  }, [ready, user, router]);

  if (!ready || !user) {
    return (
      <PremiumLoader label={ta("loading")} />
    );
  }

  if (user.role !== "seller") {
    return <SellerApplyGate />;
  }

  return (
    <section className="wrap py-8 md:py-12">
      <div className="mb-8">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">
          {t("eyebrow")}
        </p>
        <h1 className="font-display text-[clamp(1.9rem,3.5vw,2.6rem)] font-semibold leading-tight">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-2 max-w-[52ch] text-[var(--muted)]">{subtitle}</p>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <aside className="h-fit rounded-2xl border border-[var(--line)] bg-white/75 p-3">
          <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
            {user.name}
          </p>
          <nav className="grid gap-1" aria-label={t("navLabel")}>
            {NAV.map((item) => {
              const active =
                item.href === "/seller"
                  ? pathname === "/seller"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    active
                      ? "bg-[var(--ink)] text-[var(--cream)]"
                      : "text-[var(--ink-soft)] hover:bg-[var(--mist)]"
                  }`}
                >
                  {t(item.key)}
                </Link>
              );
            })}
          </nav>
          <Link
            href="/account"
            className="mt-3 block rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--teal)] hover:bg-[var(--mist)]"
          >
            {t("customerPortal")}
          </Link>
          <button
            type="button"
            onClick={() => {
              signOut();
              router.push("/auth/login");
            }}
            className="mt-1 w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[var(--sale)] hover:bg-[var(--mist)]"
          >
            {ta("signOut")}
          </button>
        </aside>

        <div className="min-w-0 rounded-2xl border border-[var(--line)] bg-white/80 p-5 md:p-7">
          {children}
        </div>
      </div>
    </section>
  );
}
