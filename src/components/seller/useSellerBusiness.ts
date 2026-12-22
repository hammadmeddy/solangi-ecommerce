"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import type { SellerBusiness } from "@/lib/seller-business";

/** The seller's business types, marketplace models and their history. */
export function useSellerBusiness() {
  const { user } = useAuth();
  const isSeller = user?.role === "seller";
  const [data, setData] = useState<SellerBusiness | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setData(await apiGet<SellerBusiness>("/api/seller/business"));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (isSeller) void load();
  }, [isSeller, load]);
  return { data, setData, failed };
}
