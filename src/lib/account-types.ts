/**
 * The account types on the sign-in and sign-up pages. One Solangi account
 * (mobile + email + password) opens each of them; the tab decides which panel
 * you land in. Affiliate, MLM and Investor show their program page until those
 * panels are built.
 */
export const ACCOUNT_TYPES = ["customer", "seller", "affiliate", "mlm", "investor"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_HOME: Record<AccountType, "/account" | "/seller" | "/affiliate" | "/mlm" | "/investor"> = {
  customer: "/account",
  seller: "/seller",
  affiliate: "/affiliate",
  mlm: "/mlm",
  investor: "/investor",
};

/** Programs that don't have their own panel yet. */
export const COMING_SOON: ReadonlySet<AccountType> = new Set(["affiliate", "mlm", "investor"]);

export function parseAccountType(value: string | null | undefined): AccountType {
  return (ACCOUNT_TYPES as readonly string[]).includes(value ?? "") ? (value as AccountType) : "customer";
}
