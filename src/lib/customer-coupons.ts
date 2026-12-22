export type CustomerCoupon = {
  code: string;
  kind: string;
  value: number;
  minOrderPkr: number;
  maxDiscountPkr: number | null;
  expiresAt: string | null;
  description: string;
  usesLeft: number;
};
