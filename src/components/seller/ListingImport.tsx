"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { apiSend } from "@/lib/api-client";
import { IMPORT_COLUMNS, IMPORT_MAX_ROWS } from "@/lib/csv";
import { useToast } from "@/components/ui/Toaster";
import { ghostBtn, primaryBtn } from "@/components/admin/AdminBits";
import type { ModelId } from "@/lib/marketplace";

type Result = { checked: boolean; results: { row: number; name: string; ok: boolean; error?: string }[] };

/** Section D12: many products from one CSV file (Excel can save as CSV). */
export function ListingImport({ model, onDone, onClose }: { model: ModelId; onDone: () => void; onClose: () => void }) {
  const t = useTranslations("Listing");
  const toast = useToast();
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function template() {
    const example = [model, "Cotton shirt", "fashion", "1500", "20", "Soft cotton shirt, all sizes", "SHIRT-01", "My brand", "new", "1300", "1", "10"];
    // The BOM makes Excel read Urdu text correctly.
    const blob = new Blob([`\uFEFF${IMPORT_COLUMNS.join(",")}\r\n${example.map((c) => (c.includes(",") ? `"${c}"` : c)).join(",")}\r\n`], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "solangi-products.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function send(text: string, check: boolean, draft = false) {
    setBusy(true);
    setError("");
    try {
      const res = await apiSend<Result>("POST", "/api/seller/listings/import", { csv: text, check, draft });
      setResult(res);
      if (!check) {
        toast.success(t("imported", { n: res.results.filter((r) => r.ok).length }));
        setCsv("");
        onDone();
      }
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : t("importFailed"));
    } finally {
      setBusy(false);
    }
  }

  const good = result?.results.filter((r) => r.ok).length ?? 0;
  const bad = result?.results.filter((r) => !r.ok) ?? [];

  return (
    <section className="mb-6 rounded-xl border border-[var(--line)] bg-white p-4 md:p-5">
      <h2 className="font-display text-lg font-semibold">{t("importTitle")}</h2>
      <ol className="my-3 grid list-inside list-decimal gap-1 text-sm text-[var(--muted)]">
        <li>{t("importStep1")}</li>
        <li>{t("importStep2", { max: IMPORT_MAX_ROWS })}</li>
        <li>{t("importStep3")}</li>
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={ghostBtn} onClick={template}>
          {t("downloadTemplate")}
        </button>
        <label className={`${ghostBtn} cursor-pointer`}>
          {t("chooseCsv")}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const text = await file.text();
              setCsv(text);
              setFileName(file.name);
              void send(text, true);
            }}
          />
        </label>
        <button type="button" className={ghostBtn} onClick={onClose}>
          {t("close")}
        </button>
      </div>
      {error ? <p role="alert" className="mt-3 text-sm font-medium text-[var(--sale)]">{error}</p> : null}
      {result ? (
        <div className="mt-4 text-sm">
          <p className="font-semibold">
            {fileName}: {t(result.checked ? "importReady" : "importSaved", { n: good })}
            {bad.length ? <span className="text-[var(--sale)]"> · {t("importBad", { n: bad.length })}</span> : null}
          </p>
          {bad.length ? (
            <ul className="mt-2 max-h-60 overflow-auto rounded-lg border border-[var(--line)]">
              {bad.map((r) => (
                <li key={r.row} className="border-b border-[var(--line)] px-3 py-1.5 last:border-0">
                  <strong>{t("rowN", { n: r.row })}</strong> {r.name ? `· ${r.name} ` : ""}· <span className="text-[var(--sale)]">{r.error}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {result.checked && good && csv ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primaryBtn} disabled={busy} onClick={() => void send(csv, false)}>
                {t("importSubmit", { n: good })}
              </button>
              <button type="button" className={ghostBtn} disabled={busy} onClick={() => void send(csv, false, true)}>
                {t("importDrafts")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
