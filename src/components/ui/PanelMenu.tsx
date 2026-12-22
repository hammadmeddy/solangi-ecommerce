"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

/** Side menu of the seller and admin panels; on phones and tablets it folds into one button. */
export function PanelMenu<H extends string>({
  root,
  items,
  name,
  label,
  children,
}: {
  root: H;
  items: { href: H; label: string }[];
  name: string;
  label: string;
  /** Links under the menu, such as sign out. */
  children: ReactNode;
}) {
  const t = useTranslations("Customer");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => (href === root ? pathname === root : pathname === href || pathname.startsWith(`${href}/`));
  const current = items.find((i) => isActive(i.href));

  return (
    <aside className="h-fit rounded-2xl border border-[var(--line)] bg-white/75 p-2 lg:p-3">
      <button
        type="button"
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start lg:hidden"
        aria-expanded={open}
        aria-controls="panel-menu"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[0.65rem] font-semibold uppercase tracking-wider text-[var(--muted)]">{t("navMenu")}</span>
          <span className="block truncate text-sm font-semibold">{current?.label ?? name}</span>
        </span>
        <ChevronDown size={18} aria-hidden className={`transition ${open ? "rotate-180" : ""}`} />
      </button>
      <div id="panel-menu" className={`${open ? "block" : "hidden"} border-t border-[var(--line)] pt-2 lg:block lg:border-0 lg:pt-0`}>
        <p className="hidden px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-[var(--muted)] lg:block">{name}</p>
        <nav className="grid grid-cols-2 gap-1 lg:grid-cols-1" aria-label={label}>
          {items.map((item) => {
            const active = item === current;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active ? "bg-[var(--ink)] text-[var(--cream)]" : "text-[var(--ink-soft)] hover:bg-[var(--mist)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        {children}
      </div>
    </aside>
  );
}
