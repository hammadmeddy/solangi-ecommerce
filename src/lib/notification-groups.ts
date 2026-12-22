/** Tabs on the notifications page, and the alert types under each. */
export const NOTE_GROUPS = {
  orders: ["order_placed", "order_status", "return_update"],
  payments: ["wallet_credit", "withdrawal_update", "coin_withdrawal_update"],
  coins: ["coins_earned", "referral_bonus"],
  rank: ["rank_up", "reward_update"],
  offers: ["promotion"],
} as const;

export type NoteGroup = keyof typeof NOTE_GROUPS;

export const isNoteGroup = (v: string | null): v is NoteGroup => v !== null && Object.hasOwn(NOTE_GROUPS, v);
