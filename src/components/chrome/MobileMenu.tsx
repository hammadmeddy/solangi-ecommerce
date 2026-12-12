"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useCart } from "@/components/providers/CartProvider";
import { useCustomer } from "@/components/providers/CustomerProvider";
import { SolangiLogo } from "@/components/brand/SolangiLogo";

type Props = { open: boolean; onClose: () => void };

/**
 * Phone menu: a panel that slides in from the end edge over a dimmed page.
 * Closes on any link, the close button, a tap outside, Escape or a page change.
 * Rendered into <body> because the sticky header's backdrop blur would
 * otherwise trap a fixed-position panel inside the header.
 */
export function MobileMenu({ open, onClose }: Props) {
  const t = useTranslations("Menu");
  const tm = useTranslations("Modes");
  const { user, signOut } = useAuth();
  const { count } = useCart();
  const { wishlist } = useCustomer();
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setMounted(true), []);

  // A page change (including browser back) always closes the menu.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current !== pathname) {
      lastPath.current = pathname;
      onClose();
    }
  }, [pathname, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!mounted) return null;

  const isAdmin = user?.role === "admin";

  return createPortal(
    <div
      className={`md:hidden fixed inset-0 z-[100] ${open ? "" : "pointer-events-none"}`}
      aria-hidden={!open}
    >
      <div
        className={`absolute inset-0 bg-[rgba(12,36,33,0.45)] backdrop-blur-[2px] transition-opacity duration-300 ${
          open ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />
      <nav
        id="mobile-menu"
        role="dialog"
        aria-modal="true"
        aria-label={t("title")}
        inert={!open}
        className={`absolute inset-y-0 end-0 flex w-[min(86vw,340px)] flex-col bg-[var(--cream)] shadow-[0_0_40px_rgba(12,36,33,0.25)] transition-transform duration-300 ease-out ${
          open ? "translate-x-0" : "ltr:translate-x-full rtl:-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
          <Link href="/" onClick={onClose} aria-label="Solangi Ecommerce home">
            <SolangiLogo size={40} showTagline={false} />
          </Link>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="grid h-10 w-10 place-items-center rounded-full border border-[var(--line)] bg-white text-[var(--ink)]"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          {user ? (
            <div className="mb-4 rounded-xl bg-[var(--ink)] px-4 py-3 text-[var(--cream)]">
              <p className="text-xs text-[var(--gold-light)]">{t("hello")}</p>
              <p className="truncate font-semibold">{user.name}</p>
              <Link
                href={isAdmin ? "/admin" : "/account"}
                onClick={onClose}
                className="mt-2 inline-flex rounded-full bg-[var(--gold)] px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                {isAdmin ? t("dashboard") : t("myAccount")}
              </Link>
            </div>
          ) : (
            <div className="mb-5 rounded-2xl border border-[var(--line)] bg-white/80 p-4">
              <p className="font-display text-[1.35rem] font-semibold leading-tight text-[var(--ink)]">
                {t("welcomeTitle")}
              </p>
              <p className="mb-4 mt-1 text-[0.8rem] leading-snug text-[var(--muted)]">{t("welcomeBody")}</p>
              <Link
                href="/auth/login"
                onClick={onClose}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ink)] text-[0.92rem] font-semibold text-[var(--cream)] active:bg-[var(--teal)]"
              >
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <circle cx="12" cy="8" r="3.5" />
                  <path d="M5 19.5c1.8-3.2 4.2-4.8 7-4.8s5.2 1.6 7 4.8" />
                </svg>
                {t("signIn")}
              </Link>
              <Link
                href="/auth/register"
                onClick={onClose}
                className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl border-[1.5px] border-[var(--ink)] bg-white text-[0.92rem] font-semibold text-[var(--ink)] active:bg-[var(--cream)]"
              >
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                </svg>
                {t("register")}
              </Link>
            </div>
          )}

          <Section title={t("shop")}>
            <Item href="/mode/retail" onClose={onClose}>{tm("retail")}</Item>
            <Item href="/mode/wholesale" onClose={onClose}>{tm("wholesale")}</Item>
            <Item href="/mode/used" onClose={onClose}>{tm("used")}</Item>
            <Item href="/mode/services" onClose={onClose}>{tm("services")}</Item>
            <Item href="/search" onClose={onClose}>{t("search")}</Item>
          </Section>

          <Section title={t("yours")}>
            <Item href="/cart" onClose={onClose} badge={count || undefined}>{t("cart")}</Item>
            <Item href="/account/wishlist" onClose={onClose} badge={wishlist.length || undefined}>
              {t("wishlist")}
            </Item>
            {user && !isAdmin ? (
              <>
                <Item href="/account/orders" onClose={onClose}>{t("orders")}</Item>
                <Item href="/account/notifications" onClose={onClose}>{t("notifications")}</Item>
              </>
            ) : null}
            <Item href="/auth/register?role=seller" onClose={onClose}>{t("sell")}</Item>
          </Section>

          <Section title={t("help")}>
            <Item href="/help/contact" onClose={onClose}>{t("contact")}</Item>
            <Item href="/help/faqs" onClose={onClose}>{t("faqs")}</Item>
            <Item href="/help/shipping" onClose={onClose}>{t("shipping")}</Item>
          </Section>

          {user ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                void signOut();
              }}
              className="mt-2 w-full rounded-full border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--sale)]"
            >
              {t("signOut")}
            </button>
          ) : null}
        </div>
      </nav>
    </div>,
    document.body,
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-4">
      <p className="mb-1 px-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">{title}</p>
      <ul className="overflow-hidden rounded-xl border border-[var(--line)] bg-white/70">{children}</ul>
    </div>
  );
}

function Item({
  href,
  onClose,
  badge,
  children,
}: {
  href: string;
  onClose: () => void;
  badge?: number;
  children: ReactNode;
}) {
  return (
    <li className="border-b border-[var(--line)] last:border-b-0">
      <Link
        href={href}
        onClick={onClose}
        className="flex items-center justify-between px-4 py-3 text-[0.92rem] font-medium text-[var(--ink)] active:bg-[var(--line)]/40"
      >
        <span>{children}</span>
        {badge ? (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[var(--gold)] px-1.5 text-[0.68rem] font-bold text-white">
            {badge}
          </span>
        ) : (
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-[var(--muted)] rtl:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </Link>
    </li>
  );
}
