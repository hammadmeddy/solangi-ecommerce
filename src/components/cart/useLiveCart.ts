"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiGet } from "@/lib/api-client";
import { qtyLimits } from "@/lib/qty";
import { qtyProblem, unitPriceFor } from "@/lib/cart-price";
import type { DemoProduct } from "@/lib/products";
import { useCart } from "@/components/providers/CartProvider";

/**
 * Keeps the basket in step with the shop: today's unit price for each quantity (sales
 * start and end, larger quantities cost less) and the limits per order.
 */
export function useLiveCart() {
  const { lines, setQty } = useCart();
  const [products, setProducts] = useState<Record<string, DemoProduct>>({});
  const idsKey = lines.map((l) => l.productId).sort().join(",");

  useEffect(() => {
    if (!idsKey) return;
    apiGet<{ products: DemoProduct[] }>(`/api/products?ids=${encodeURIComponent(idsKey)}`)
      .then((d) => setProducts(Object.fromEntries(d.products.map((p) => [p.id, p]))))
      .catch(() => undefined);
  }, [idsKey]);

  const limits = useMemo(
    () => Object.fromEntries(Object.values(products).map((p) => [p.id, qtyLimits(p)])),
    [products],
  );

  useEffect(() => {
    for (const line of lines) {
      const p = products[line.productId];
      const l = limits[line.productId];
      if (!p || !l) continue;
      const qty = Math.min(l.max, Math.max(l.min, line.qty));
      const price = unitPriceFor(p, qty);
      if (qty !== line.qty || price !== line.pricePkr) setQty(line.productId, qty, price);
    }
  }, [products, limits, lines, setQty]);

  const changeQty = useCallback(
    (productId: string, qty: number) => {
      const p = products[productId];
      setQty(productId, qty, p ? unitPriceFor(p, qty) : undefined);
    },
    [products, setQty],
  );

  const problems: Record<string, string> = {};
  for (const line of lines) {
    const p = products[line.productId];
    const allowed = p ? qtyProblem(p, line.qty) : null;
    if (allowed) problems[line.productId] = allowed;
  }

  return { limits, problems, changeQty };
}
