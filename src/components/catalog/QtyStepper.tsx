"use client";

import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { clampQty } from "@/lib/qty";

/** − n + picker that keeps the quantity between the product's minimum and maximum. */
export function QtyStepper({
  value,
  min,
  max,
  onChange,
  size = "md",
}: {
  value: number;
  min: number;
  max: number;
  onChange: (qty: number) => void;
  size?: "sm" | "md";
}) {
  const t = useTranslations("Catalog");
  const box = size === "sm" ? "h-8 w-8" : "h-11 w-11";
  const limits = { min, max };
  return (
    <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-white" dir="ltr">
      <button
        type="button"
        aria-label={t("qtyLess")}
        disabled={value <= min}
        onClick={() => onChange(clampQty(value - 1, limits))}
        className={`${box} grid place-items-center rounded-full text-[var(--ink)] hover:bg-[var(--mist)] disabled:opacity-30`}
      >
        <Minus size={16} aria-hidden />
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        aria-label={t("qtyLabel")}
        onChange={(e) => onChange(clampQty(Number(e.target.value), limits))}
        className={`${size === "sm" ? "w-10 text-sm" : "w-12"} appearance-none bg-transparent text-center font-semibold outline-none [&::-webkit-inner-spin-button]:appearance-none`}
      />
      <button
        type="button"
        aria-label={t("qtyMore")}
        disabled={value >= max}
        onClick={() => onChange(clampQty(value + 1, limits))}
        className={`${box} grid place-items-center rounded-full text-[var(--ink)] hover:bg-[var(--mist)] disabled:opacity-30`}
      >
        <Plus size={16} aria-hidden />
      </button>
    </div>
  );
}
