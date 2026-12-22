"use client";

import { useTranslations } from "next-intl";

export type HistoryRow = {
  id: string;
  scope?: string;
  refKey?: string;
  action: string;
  note: string;
  byAdmin: boolean;
  createdAt: string;
};

/** Status changes, newest first. Shared by the seller and admin screens. */
export function BusinessHistory({ rows, title }: { rows: HistoryRow[]; /** Given when the list was asked for, so it starts open */ title?: string }) {
  const t = useTranslations("Market");
  if (!rows.length) return null;
  const subject = (h: HistoryRow) =>
    h.scope === "type" ? `${t(`type.${h.refKey}.name`)}: ` : h.scope === "model" ? `${t(`model.${h.refKey}.short`)}: ` : "";
  return (
    <details className="mt-4 text-sm" open={Boolean(title)}>
      <summary className="cursor-pointer font-semibold text-[var(--teal)]">{title ?? t("history")}</summary>
      <ul className="mt-2 grid gap-1.5">
        {rows.map((h) => (
          <li key={h.id} className="border-b border-[var(--line)] pb-1.5 text-xs">
            <span className="text-[var(--muted)]">{new Date(h.createdAt).toLocaleString()} · </span>
            {subject(h)}
            <strong>{t.has(`action.${h.action}`) ? t(`action.${h.action}`) : h.action}</strong>
            {h.byAdmin ? ` · ${t("bySolangi")}` : ""}
            {h.note ? <span className="text-[var(--muted)]"> · {h.action.startsWith("document_") && t.has(`doc.${h.note}`) ? t(`doc.${h.note}`) : h.note}</span> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
