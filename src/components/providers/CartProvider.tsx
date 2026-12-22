"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CART_STORAGE_KEY,
  PLACED_ORDERS_KEY,
  cartCount,
  cartSubtotal,
  type CartLine,
  type PlacedOrder,
} from "@/lib/cart";
import {
  CART_OWNER_KEY,
  decodeOwner,
  encodeOwner,
  planSignedInSync,
  planSignedOutSync,
  type LocalCart,
} from "@/lib/cart-sync";
import type { DemoProduct } from "@/lib/products";
import { unitPriceFor } from "@/lib/cart-price";
import { apiGet, apiPost, apiSend } from "@/lib/api-client";
import { useAuth } from "./AuthProvider";

type CartContextValue = {
  ready: boolean;
  lines: CartLine[];
  count: number;
  subtotalPkr: number;
  addProduct: (product: DemoProduct, qty?: number) => void;
  /** `pricePkr`: the unit price for the new quantity, when it is known */
  setQty: (productId: string, qty: number, pricePkr?: number) => void;
  removeLine: (productId: string) => void;
  clearCart: () => void;
  placedOrders: PlacedOrder[];
  /** Throws with the server's message (e.g. out of stock) if the order fails. */
  placeOrder: (input: {
    addressLabel: string;
    billingLabel?: string;
    customerName?: string;
    phone?: string;
    couponCode?: string;
    useWallet?: boolean;
    useCoins?: boolean;
    note?: string;
  }) => Promise<PlacedOrder>;
  refreshOrders: () => Promise<void>;
};

const CartContext = createContext<CartContextValue | null>(null);

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readLocalCart(): LocalCart {
  let owner: string | null | undefined;
  try {
    owner = decodeOwner(localStorage.getItem(CART_OWNER_KEY));
  } catch {
    owner = undefined;
  }
  return { lines: readJson<CartLine[]>(CART_STORAGE_KEY, []), owner };
}

/** Save the browser cart and whose it is (null = guest). */
function writeLocalCart(lines: CartLine[], owner: string | null) {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(lines));
    localStorage.setItem(CART_OWNER_KEY, encodeOwner(owner));
  } catch {
    /* ignore */
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, ready: authReady } = useAuth();
  const [ready, setReady] = useState(false);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [placedOrders, setPlacedOrders] = useState<PlacedOrder[]>([]);
  const userId = user?.id ?? user?.phone ?? null;
  const userIdRef = useRef(userId);
  /** Latest cart waiting to be saved; only the newest one is sent. */
  const pending = useRef<{ userId: string; lines: CartLine[] } | null>(null);
  const pushing = useRef(false);

  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);

  const persistLocal = useCallback(
    (next: CartLine[]) => {
      setLines(next);
      writeLocalCart(next, userId);
    },
    [userId],
  );

  const pushServer = useCallback(
    (next: CartLine[]) => {
      if (!userId) return;
      pending.current = { userId, lines: next };
      if (pushing.current) return;
      pushing.current = true;
      void (async () => {
        while (pending.current) {
          const job = pending.current;
          pending.current = null;
          // The PUT goes to whoever's session cookie is current: drop saves
          // queued for an account that has since signed out or switched.
          if (job.userId !== userIdRef.current) continue;
          try {
            await apiSend("PUT", "/api/cart", { lines: job.lines });
          } catch {
            /* keep local cart if API down */
          }
        }
        pushing.current = false;
      })();
    },
    [userId],
  );

  const refreshOrders = useCallback(async () => {
    if (!userId) {
      setPlacedOrders(readJson<PlacedOrder[]>(PLACED_ORDERS_KEY, []));
      return;
    }
    try {
      const data = await apiGet<{ orders: PlacedOrder[] }>("/api/orders");
      setPlacedOrders(data.orders || []);
      try {
        localStorage.setItem(PLACED_ORDERS_KEY, JSON.stringify(data.orders || []));
      } catch {
        /* ignore */
      }
    } catch {
      setPlacedOrders(readJson<PlacedOrder[]>(PLACED_ORDERS_KEY, []));
    }
  }, [userId]);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    (async () => {
      const local = readLocalCart();
      if (!userId) {
        const { lines: guestLines, wasSignedIn } = planSignedOutSync(local);
        if (cancelled) return;
        if (wasSignedIn) {
          // Signed out (or the session ended): don't leave this account's cart
          // or orders behind for the next person on this browser.
          try {
            localStorage.removeItem(PLACED_ORDERS_KEY);
          } catch {
            /* ignore */
          }
        }
        setLines(guestLines);
        writeLocalCart(guestLines, null);
        setPlacedOrders(readJson<PlacedOrder[]>(PLACED_ORDERS_KEY, []));
        setReady(true);
        return;
      }

      try {
        const data = await apiGet<{ lines: CartLine[] }>("/api/cart");
        const serverLines = data.lines || [];
        const plan = planSignedInSync(local, userId, serverLines);
        if (cancelled) return;
        if (plan.pushToServer) {
          await apiSend("PUT", "/api/cart", { lines: plan.lines });
        }
        if (cancelled) return;
        // From here on the browser copy mirrors this account, so it is never merged again.
        setLines(plan.lines);
        writeLocalCart(plan.lines, userId);
      } catch {
        // Server unreachable: show what this browser has, but never another
        // account's items, and leave the owner as-is so a guest cart still
        // merges once the server is back.
        if (!cancelled) {
          setLines(local.owner === userId || typeof local.owner !== "string" ? local.lines : []);
        }
      }

      if (!cancelled) {
        await refreshOrders();
        setReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, userId, refreshOrders]);

  const applyLines = useCallback(
    (updater: (prev: CartLine[]) => CartLine[]) => {
      setLines((prev) => {
        const next = updater(prev);
        writeLocalCart(next, userId);
        pushServer(next);
        return next;
      });
    },
    [pushServer, userId],
  );

  const addProduct = useCallback(
    (product: DemoProduct, qty = 1) => {
      applyLines((prev) => {
        const existing = prev.find((l) => l.productId === product.id);
        if (existing) {
          return prev.map((l) =>
            l.productId === product.id
              ? { ...l, qty: l.qty + qty, pricePkr: unitPriceFor(product, l.qty + qty) }
              : l,
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            category: product.category,
            categoryId: product.categoryId,
            pricePkr: unitPriceFor(product, qty),
            qty,
          },
        ];
      });
    },
    [applyLines],
  );

  const setQty = useCallback(
    (productId: string, qty: number, pricePkr?: number) => {
      const nextQty = Math.max(0, Math.floor(qty));
      applyLines((prev) =>
        nextQty === 0
          ? prev.filter((l) => l.productId !== productId)
          : prev.map((l) => (l.productId === productId ? { ...l, qty: nextQty, ...(pricePkr != null ? { pricePkr } : {}) } : l)),
      );
    },
    [applyLines],
  );

  const removeLine = useCallback(
    (productId: string) => {
      applyLines((prev) => prev.filter((l) => l.productId !== productId));
    },
    [applyLines],
  );

  const clearCart = useCallback(() => {
    persistLocal([]);
    if (userId) {
      void apiSend("DELETE", "/api/cart").catch(() => undefined);
    }
  }, [persistLocal, userId]);

  const placeOrder = useCallback(
    async (input: {
      addressLabel: string;
    billingLabel?: string;
      customerName?: string;
      phone?: string;
      couponCode?: string;
      useWallet?: boolean;
      useCoins?: boolean;
      note?: string;
    }) => {
      const res = await apiPost<{ order: PlacedOrder }>("/api/orders", {
        addressLabel: input.addressLabel,
        billingLabel: input.billingLabel,
        customerName: input.customerName,
        phone: input.phone,
        payment: "COD",
        couponCode: input.couponCode || undefined,
        useWallet: input.useWallet || undefined,
        useCoins: input.useCoins || undefined,
        note: input.note || undefined,
        lines: lines.map((l) => ({ productId: l.productId, qty: l.qty })),
      });
      const order = res.order;

      setPlacedOrders((prev) => {
        const next = [order, ...prev.filter((o) => o.id !== order.id)];
        try {
          localStorage.setItem(PLACED_ORDERS_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
      persistLocal([]);
      return order;
    },
    [lines, persistLocal],
  );

  const value = useMemo(
    () => ({
      ready,
      lines,
      count: cartCount(lines),
      subtotalPkr: cartSubtotal(lines),
      addProduct,
      setQty,
      removeLine,
      clearCart,
      placedOrders,
      placeOrder,
      refreshOrders,
    }),
    [
      ready,
      lines,
      addProduct,
      setQty,
      removeLine,
      clearCart,
      placedOrders,
      placeOrder,
      refreshOrders,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
