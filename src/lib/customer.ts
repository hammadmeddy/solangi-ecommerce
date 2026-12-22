export type CustomerAddress = {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  district?: string;
  province: string;
  postalCode?: string;
  type?: AddressType;
  isDefault: boolean;
};

export const ADDRESS_TYPES = ["home", "office", "shipping", "billing", "other"] as const;
export type AddressType = (typeof ADDRESS_TYPES)[number];

export const PROVINCES = ["Punjab", "Sindh", "Khyber Pakhtunkhwa", "Balochistan", "Islamabad", "Gilgit-Baltistan", "Azad Jammu & Kashmir"] as const;

/**
 * One-line address for an order. It always ends "…, City, Province [postcode]":
 * the seller screens read the city from its second-to-last part.
 */
export function addressText(a: CustomerAddress) {
  const district = a.district?.trim();
  return [
    a.fullName,
    a.line1,
    a.line2,
    district && district.toLowerCase() !== a.city.trim().toLowerCase() ? `District ${district}` : "",
    // A comma inside the city would shift the parts.
    a.city.replace(/,/g, " "),
    [a.province.trim() || "Pakistan", a.postalCode?.trim()].filter(Boolean).join(" ").replace(/,/g, " "),
  ]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(", ");
}

/** The number a customer quotes to support. Made from the account's own id, so it never changes. */
export const accountId = (userId: string) => `SC-${userId.slice(-8).toUpperCase()}`;

export type OrderStatus = "placed" | "packed" | "shipped" | "delivered" | "cancelled";

export type CustomerOrder = {
  id: string;
  placedAt: string;
  status: OrderStatus;
  totalPkr: number;
  itemCount: number;
  summary: string;
};

export type WishlistItem = {
  productId: string;
  name: string;
  category: string;
  pricePkr: number;
  addedAt: string;
};

export const CUSTOMER_STORAGE = {
  profileExtra: "solangi-customer-profile",
  addresses: "solangi-customer-addresses",
  wishlist: "solangi-customer-wishlist",
} as const;

export const DEFAULT_ADDRESSES: CustomerAddress[] = [
  {
    id: "addr-home",
    label: "Home",
    fullName: "",
    phone: "",
    line1: "House 12, Street 7",
    line2: "Gulshan-e-Iqbal",
    city: "Karachi",
    province: "Sindh",
    isDefault: true,
  },
];
