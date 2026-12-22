"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Award,
  Bell,
  ChevronDown,
  Coins,
  Heart,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  Package,
  RotateCcw,
  ShieldCheck,
  Store,
  TicketPercent,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { Avatar } from "@/components/ui/Avatar";
import { PremiumLoader } from "@/components/ui/PremiumLoader";

type NavItem = { href: `/account${string}`; key: string; icon: LucideIcon };

/** Grouped as in the client's customer-panel spec (file 2). */
const GROUPS: { key: string; items: NavItem[] }[] = [
  {
    key: "navGroupAccount",
    items: [
      { href: "/account", key: "navDashboard", icon: LayoutDashboard },
      { href: "/account/profile", key: "navProfile", icon: UserRound },
      { href: "/account/addresses", key: "navAddresses", icon: MapPin },
      { href: "/account/settings", key: "navSettings", icon: ShieldCheck },
    ],
  },
  {
    key: "navGroupShopping",
    items: [
      { href: "/account/orders", key: "navOrders", icon: Package },
      { href: "/account/returns", key: "navReturns", icon: RotateCcw },
      { href: "/account/wishlist", key: "navWishlist", icon: Heart },
    ],
  },
  {
    key: "navGroupMoney",
    items: [
      { href: "/account/wallet", key: "navWallet", icon: Wallet },
      { href: "/account/rewards", key: "navRewards", icon: Coins },
      { href: "/account/membership", key: "navMembership", icon: Award },
      { href: "/account/coupons", key: "navCoupons", icon: TicketPercent },
    ],
  },
  {
    key: "navGroupHelp",
    items: [
      { href: "/account/notifications", key: "navNotifications", icon: Bell },
      { href: "/account/support", key: "navSupport", icon: LifeBuoy },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.items);

export function CustomerShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const t = useTranslations("Customer");
  const ta = useTranslations("Auth");
  const { user, ready, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  // Longest matching link wins, so /account doesn't light up on every page.
  const current = ALL.filter((i) => (i.href === "/account" ? pathname === "/account" : pathname.startsWith(i.href))).sort(
    (a, b) => b.href.length - a.href.length,
  )[0];

  useEffect(() => {
    if (ready && !user) router.replace("/auth/login");
  }, [ready, user, router]);

  if (!ready || !user) {
    return (
      <PremiumLoader label={ta("loading")} />
    );
  }

  return (
    <section className="wrap py-6 md:py-12">
      <div className="mb-5 md:mb-8">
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

      <div className="grid gap-4 lg:grid-cols-[230px_1fr] lg:gap-6">
        <aside className="h-fit rounded-2xl border border-[var(--line)] bg-white/75 p-2 lg:sticky lg:top-24 lg:p-3">
          {/* Phones and tablets: one compact button that opens the grouped menu. */}
          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="account-menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            {current ? <current.icon size={18} aria-hidden className="text-[var(--teal)]" /> : null}
            <span className="min-w-0 flex-1">
              <span className="block text-[0.65rem] font-semibold uppercase tracking-wider text-[var(--muted)]">{t("navMenu")}</span>
              <span className="block truncate text-sm font-semibold">{current ? t(current.key) : user.name}</span>
            </span>
            <ChevronDown size={18} aria-hidden className={`transition ${menuOpen ? "rotate-180" : ""}`} />
          </button>
          <div id="account-menu" className={`${menuOpen ? "block" : "hidden"} border-t border-[var(--line)] pt-2 lg:block lg:border-0 lg:pt-0`}>
            <p className="hidden items-center gap-2 px-3 pb-2 pt-1 text-sm font-semibold lg:flex">
              <Avatar name={user.name} at={user.avatarAt} size={32} />
              <span className="min-w-0 truncate">{user.name}</span>
            </p>
            <nav className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1" aria-label={t("navLabel")}>
              {GROUPS.map((group) => (
                <div key={group.key}>
                  <p className="px-3 pb-1 text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-[var(--gold)]">{t(group.key)}</p>
                  <ul className="grid gap-0.5">
                    {group.items.map((item) => {
                      const active = item.href === current?.href;
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setMenuOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                              active ? "bg-[var(--ink)] text-[var(--cream)]" : "text-[var(--ink-soft)] hover:bg-[var(--mist)]"
                            }`}
                          >
                            <item.icon size={16} aria-hidden className={active ? "" : "text-[var(--muted)]"} />
                            {t(item.key)}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
            <div className="mt-3 grid gap-0.5 border-t border-[var(--line)] pt-2">
              {user.role === "seller" ? (
                <Link
                  href="/seller"
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[var(--teal)] hover:bg-[var(--mist)]"
                >
                  <Store size={16} aria-hidden />
                  {t("sellerDesk")}
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  signOut();
                  router.push("/auth/login");
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm font-medium text-[var(--sale)] hover:bg-[var(--mist)]"
              >
                <LogOut size={16} aria-hidden />
                {ta("signOut")}
              </button>
            </div>
          </div>
        </aside>

        <div className="min-w-0 rounded-2xl border border-[var(--line)] bg-white/80 p-5 md:p-7">
          {children}
        </div>
      </div>
    </section>
  );
}
