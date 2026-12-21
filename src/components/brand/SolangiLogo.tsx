type Props = {
  /** mark | full */
  variant?: "mark" | "full";
  size?: number;
  className?: string;
  tone?: "dark" | "light";
  showTagline?: boolean;
  /** Extra classes for the mark image, e.g. responsive sizes that override `size`. */
  markClassName?: string;
};

/** Solangi brand mark — the round green-and-gold badge (client logo, Dec 2026). */
export function SolangiLogo({
  variant = "full",
  size = 44,
  className = "",
  tone = "dark",
  showTagline = true,
  markClassName = "",
}: Props) {
  const titleColor = tone === "light" ? "text-white" : "text-[var(--ink)]";
  const muted = tone === "light" ? "text-white/65" : "text-[var(--muted)]";
  const gold = tone === "light" ? "text-[var(--gold-light)]" : "text-[var(--gold)]";

  return (
    <span className={`inline-flex items-center gap-3 min-w-0 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo/solangi-mark.webp"
        alt="Solangi Ecommerce"
        width={size}
        height={size}
        className={`shrink-0 object-contain ${markClassName} drop-shadow-[0_6px_14px_rgba(12,36,33,0.18)]`}
      />
      {variant === "full" ? (
        <span className="flex min-w-0 flex-col leading-tight">
          {/* The brand name is always Latin, so keep it left-to-right; in Urdu pages the gap
              between the two words otherwise lands on the wrong side. */}
          <span dir="ltr" className={`max-w-full self-start truncate font-display text-[1rem] min-[340px]:text-[1.15rem] md:text-[1.35rem] font-bold tracking-tight ${titleColor}`}>
            Solangi
            <span className={`ms-1.5 text-[0.72em] font-semibold ${gold}`}>Ecommerce</span>
          </span>
          {showTagline ? (
            <span className={`mt-0.5 block truncate whitespace-nowrap text-[0.5rem] uppercase tracking-[0.02em] min-[340px]:tracking-[0.08em] sm:text-[0.625rem] sm:tracking-[0.14em] ${muted}`}>
              Your trust is our wealth
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
