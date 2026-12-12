"use client";

import { useTranslations } from "next-intl";
import { useAuth } from "@/components/providers/AuthProvider";
import { useCustomer } from "@/components/providers/CustomerProvider";
import { useToast } from "@/components/ui/Toaster";
import type { DemoProduct } from "@/lib/products";

type Props = {
  product: Pick<DemoProduct, "id" | "name" | "category" | "pricePkr">;
  /** icon: round heart over a product photo. pill: labelled button beside "Add to cart". */
  variant?: "icon" | "pill";
  className?: string;
};

/** Heart toggle that saves a product to the wishlist (account for signed-in users, this browser for guests). */
export function WishlistButton({ product, variant = "icon", className = "" }: Props) {
  const t = useTranslations("Wishlist");
  const { user } = useAuth();
  const { wishlist, toggleWishlist } = useCustomer();
  const toast = useToast();
  const saved = wishlist.some((w) => w.productId === product.id);

  function onClick(e: React.MouseEvent) {
    // The icon sits on top of a card link: don't open the product.
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist({
      productId: product.id,
      name: product.name,
      category: product.category,
      pricePkr: product.pricePkr,
    });
    if (saved) toast.info(t("removedTitle"));
    else toast.success(t("addedTitle"), user ? t("addedDetail") : t("addedGuestDetail"));
  }

  const label = saved ? t("remove") : t("add");

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={saved}
        className={`inline-flex items-center gap-2 rounded-full border px-5 py-3 text-sm font-semibold transition-colors ${
          saved
            ? "border-[var(--sale)] text-[var(--sale)]"
            : "border-[var(--line)] hover:border-[var(--sale)] hover:text-[var(--sale)]"
        } ${className}`}
      >
        <HeartIcon filled={saved} className="h-[18px] w-[18px]" />
        {saved ? t("saved") : t("save")}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={label}
      title={label}
      className={`grid h-9 w-9 place-items-center rounded-full bg-white/90 shadow-[0_4px_12px_rgba(12,36,33,0.12)] backdrop-blur transition-transform hover:scale-110 ${
        saved ? "text-[var(--sale)]" : "text-[var(--ink)]"
      } ${className}`}
    >
      <HeartIcon filled={saved} className="h-[18px] w-[18px]" />
    </button>
  );
}

export function HeartIcon({ filled = false, className = "" }: { filled?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" />
    </svg>
  );
}
