export type SellerPrefs = { emailOrders: boolean; emailMoney: boolean; emailOther: boolean; ordersTab: "new" | "open" | "all" };

export const DEFAULT_PREFS: SellerPrefs = { emailOrders: true, emailMoney: true, emailOther: true, ordersTab: "open" };

export function sellerPrefs(raw: string | null | undefined): SellerPrefs {
  try {
    return { ...DEFAULT_PREFS, ...(raw ? (JSON.parse(raw) as Partial<SellerPrefs>) : {}) };
  } catch {
    return DEFAULT_PREFS;
  }
}
