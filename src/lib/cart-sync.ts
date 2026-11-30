import type { CartLine } from "@/lib/cart";

/**
 * Who the browser cart (`solangi-cart`) belongs to, stored next to it.
 * - a user id: the browser copy mirrors that account's server cart
 * - "" : a guest cart, not yet merged into any account
 * - key missing: data written before this key existed
 */
export const CART_OWNER_KEY = "solangi-cart-owner";

/** The browser cart plus whose cart it is. */
export type LocalCart = {
  lines: CartLine[];
  /** userId the lines belong to; null = guest; undefined = unknown (older browser data). */
  owner: string | null | undefined;
};

export function encodeOwner(owner: string | null): string {
  return owner ?? "";
}

export function decodeOwner(raw: string | null): string | null | undefined {
  if (raw === null) return undefined;
  return raw === "" ? null : raw;
}

/** Adds quantities: guest items on top of what the account already had. */
export function mergeLines(a: CartLine[], b: CartLine[]): CartLine[] {
  const map = new Map<string, CartLine>();
  for (const line of [...a, ...b]) {
    const prev = map.get(line.productId);
    if (!prev) {
      map.set(line.productId, { ...line });
      continue;
    }
    map.set(line.productId, { ...prev, qty: prev.qty + line.qty });
  }
  return [...map.values()];
}

/** Union keeping the larger quantity, so running it twice changes nothing. */
function unionLines(primary: CartLine[], extra: CartLine[]): CartLine[] {
  const map = new Map<string, CartLine>();
  for (const line of primary) map.set(line.productId, { ...line });
  for (const line of extra) {
    const prev = map.get(line.productId);
    if (!prev) map.set(line.productId, { ...line });
    else if (line.qty > prev.qty) map.set(line.productId, { ...prev, qty: line.qty });
  }
  return [...map.values()];
}

/**
 * Decide the cart once a signed-in user's server cart has loaded.
 * The server cart is the source of truth; only a guest cart is merged in, and
 * the caller marks the browser copy as owned by `userId` so it never merges again.
 */
export function planSignedInSync(
  local: LocalCart,
  userId: string,
  serverLines: CartLine[],
): { lines: CartLine[]; pushToServer: boolean } {
  let lines: CartLine[];
  if (local.owner === userId) {
    lines = serverLines;
  } else if (local.owner === null) {
    lines = local.lines.length ? mergeLines(serverLines, local.lines) : serverLines;
  } else if (local.owner === undefined) {
    // Older browser data: it may be a guest cart or a copy of this account's
    // cart that was already merged. A max-union keeps guest items without
    // doubling anything that is already on the server.
    lines = unionLines(serverLines, local.lines);
  } else {
    // Someone else's cart: never carry it into this account.
    lines = serverLines;
  }
  return { lines, pushToServer: JSON.stringify(lines) !== JSON.stringify(serverLines) };
}

/**
 * Decide the cart when nobody is signed in. A cart that belonged to an account
 * is cleared (its items stay saved on that account's server cart), so the next
 * person on this browser starts empty. Guest carts, and older data whose owner
 * is unknown, are kept as the guest cart.
 */
export function planSignedOutSync(local: LocalCart): { lines: CartLine[]; wasSignedIn: boolean } {
  const wasSignedIn = typeof local.owner === "string";
  return { lines: wasSignedIn ? [] : local.lines, wasSignedIn };
}
