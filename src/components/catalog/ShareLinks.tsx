"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useToast } from "@/components/ui/Toaster";

/** WhatsApp, Facebook and copy-link buttons. */
export function ShareLinks({ path, text }: { path: string; text: string }) {
  const to = useTranslations("Ops");
  const locale = useLocale();
  const toast = useToast();
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = `${origin}/${locale}${path}`;
  const cls = "rounded-full border border-[var(--line)] px-3.5 py-1.5 text-xs font-semibold hover:border-[var(--teal)]";
  return (
    <span className="flex flex-wrap gap-2">
      <a className={cls} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`}>
        WhatsApp
      </a>
      <a className={cls} target="_blank" rel="noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}>
        Facebook
      </a>
      <button
        type="button"
        className={cls}
        onClick={() =>
          navigator.clipboard.writeText(url).then(
            () => toast.success(to("linkCopied")),
            () => toast.error(url),
          )
        }
      >
        {to("copyLink")}
      </button>
    </span>
  );
}
