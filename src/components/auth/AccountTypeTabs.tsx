"use client";

import { useTranslations } from "next-intl";
import { BadgePercent, Briefcase, Network, ShoppingBag, Store } from "lucide-react";
import { ACCOUNT_TYPES, COMING_SOON, type AccountType } from "@/lib/account-types";

const ICONS: Record<AccountType, typeof ShoppingBag> = {
  customer: ShoppingBag,
  seller: Store,
  affiliate: BadgePercent,
  mlm: Network,
  investor: Briefcase,
};

/** Customer / Seller / Affiliate / MLM / Investor: which panel to open after signing in. */
export function AccountTypeTabs({
  value,
  onChange,
}: {
  value: AccountType;
  onChange: (next: AccountType) => void;
}) {
  const t = useTranslations("Auth");
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium text-[var(--ink)]">{t("accountType")}</legend>
      <div role="radiogroup" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {ACCOUNT_TYPES.map((type) => {
          const Icon = ICONS[type];
          const active = value === type;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(type)}
              className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-center text-[0.78rem] font-semibold leading-tight transition ${
                active
                  ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--cream)]"
                  : "border-[var(--line)] bg-[var(--cream)] text-[var(--ink)] hover:border-[var(--teal)]"
              }`}
            >
              <Icon size={18} aria-hidden />
              {t(`type_${type}`)}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-[var(--muted)]">
        {COMING_SOON.has(value) ? t("typeSoon") : t(`type_${value}_hint`)}
      </p>
    </fieldset>
  );
}
