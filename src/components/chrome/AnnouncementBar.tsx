"use client";

import { useTranslations } from "next-intl";
import { useAdminMedia } from "@/components/providers/AdminMediaProvider";

/** Dark strip above the header with the shop's offers scrolling across. */
export function AnnouncementBar() {
  const t = useTranslations("Announce");
  const { media } = useAdminMedia();
  const custom = media.announcement?.trim();

  const items = custom
    ? [<span key="custom">{custom}</span>]
    : [
        <span key="delivery">
          <strong className="font-semibold text-[var(--gold-light)]">{t("deliveryStrong")}</strong>{" "}
          {t("delivery")}
        </span>,
        <span key="sell">{t("sell")}</span>,
        <span key="payments">{t("payments")}</span>,
      ];

  // The strip holds the messages twice so it can loop without a gap.
  const run = (copy: number) => (
    <div className="marquee-group" aria-hidden={copy > 0 ? true : undefined}>
      {items.map((item, i) => (
        <span key={`${copy}-${i}`} className="inline-flex items-center gap-8 pe-8">
          {item}
          <span className="text-[var(--gold-light)] opacity-60" aria-hidden="true">
            ✦
          </span>
        </span>
      ))}
    </div>
  );

  return (
    <div className="marquee bg-[var(--ink)] py-2 text-[0.78rem] text-[rgba(247,244,238,0.9)]">
      <div className="marquee-track">
        {run(0)}
        {run(1)}
      </div>
    </div>
  );
}
