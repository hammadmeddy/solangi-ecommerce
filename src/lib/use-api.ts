"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet } from "@/lib/api-client";

/** Loads JSON from our API and keeps the last good answer while it reloads. */
export function useApi<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setData(await apiGet<T>(url));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [url]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, setData, failed, reload };
}
