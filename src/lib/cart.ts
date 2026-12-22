export type CartLine = {
  productId: string;
  name: string;
  category: string;
  categoryId: string;
  pricePkr: number;
  qty: number;
};

import type { OrderStatusValue } from "@/lib/order-status";

export type PlacedOrder = {
  id: string;
  placedAt: string;
  status: OrderStatusValue | string;
  totalPkr: number;
  itemCount: number;
  summary: string;
  payment: "COD" | string;
  addressLabel: string;
  billingLabel?: string;
  customerName?: string | null;
  phone?: string | null;
  createdAt?: string;
  updatedAt?: string;
  customerNote?: string;
  /** "" | requested | declined */
  cancelRequest?: string;
  cancelNote?: string;
  canCancel?: boolean;
  canAskCancel?: boolean;
  couponCode?: string | null;
  discountPkr?: number;
  walletPaidPkr?: number;
  coinsRedeemed?: number;
  coinDiscountPkr?: number;
  coinsAwarded?: number;
  coinsExpected?: number;
  codDuePkr?: number;
  deliveredAt?: string | null;
  returnStatus?: string | null;
  canReturn?: boolean;
  returnUntil?: string | null;
  lines?: {
    id?: string;
    productId: string | null;
    name: string;
    qty: number;
    pricePkr: number;
    sellerId?: string | null;
    itemStatus?: string;
    stage?: string;
    accepted?: boolean;
    courier?: string | null;
    trackingNumber?: string | null;
  }[];
};

export const CART_STORAGE_KEY = "solangi-cart";
export const PLACED_ORDERS_KEY = "solangi-placed-orders";

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.qty, 0);
}

export function cartSubtotal(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.pricePkr * line.qty, 0);
}
