"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { apiSend } from "@/lib/api-client";
import { readDataUrl } from "@/lib/read-file";
import { useToast } from "@/components/ui/Toaster";
import { ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";
import { CATEGORIES } from "@/lib/categories";
import {
  DOC_KINDS,
  REQUIRED_DOCS,
  REQUIRED_FIELDS,
  missingFor,
  type BusinessProfile,
  type DocKind,
  type ProfileField,
} from "@/lib/marketplace";
import type { ClientSellerType, SellerBusiness } from "@/lib/seller-business";

const GROUPS: { key: string; fields: ProfileField[] }[] = [
  { key: "business", fields: ["storeName", "businessName", "brandName", "contactPhone", "contactEmail", "description"] },
  { key: "owner", fields: ["ownerName", "fatherName", "cnic", "ownerPhone", "ownerEmail", "designation"] },
  { key: "registration", fields: ["regType", "regNumber", "companyDetails", "ownershipDetails"] },
  { key: "address", fields: ["country", "province", "city", "district", "area", "postalCode", "address", "warehouse", "mapUrl"] },
  { key: "category", fields: ["subcategories", "services", "activity"] },
  { key: "tax", fields: ["ntn", "strn", "taxStatus", "taxpayerType"] },
];
const LONG: ProfileField[] = ["description", "address", "activity", "companyDetails", "ownershipDetails", "warehouse"];
const MAX_BYTES = 2_000_000;

export function BusinessTypeForm({
  row,
  onChange,
  onDone,
}: {
  row: ClientSellerType;
  onChange: (data: SellerBusiness) => void;
  onDone: () => void;
}) {
  const t = useTranslations("Market");
  const toast = useToast();
  const [profile, setProfile] = useState<BusinessProfile>(row.profile);
  const [kind, setKind] = useState<DocKind>("cnic");
  const [busy, setBusy] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const locked = row.status === "pending" || row.status === "under_review";
  const required = REQUIRED_FIELDS[row.type];
  const missing = useMemo(() => missingFor(row.type, profile, row.documents.map((d) => d.kind)), [row, profile]);
  const anyMissing = missing.fields.length > 0 || missing.categories || missing.docs.length > 0;
  const canRemoveDocs = !locked && row.status !== "approved";

  async function run(job: () => Promise<SellerBusiness>, message: string) {
    setBusy(true);
    try {
      onChange(await job());
      toast.success(message);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function send(action: "save" | "submit") {
    if (action === "submit" && anyMissing) {
      setShowMissing(true);
      toast.error(t("fillRequired"));
      return;
    }
    const ok = await run(
      () => apiSend<SellerBusiness>("POST", "/api/seller/business", { type: row.type, action, profile }),
      action === "submit" ? t("sentForApproval") : t("saved"),
    );
    if (ok && action === "submit") onDone();
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) return toast.error(t("fileTooBig"));
    const dataUrl = await readDataUrl(file);
    await run(
      () => apiSend<SellerBusiness>("POST", "/api/seller-documents", { type: row.type, kind, fileName: file.name, dataUrl }),
      t("docAdded"),
    );
  }

  return (
    <form
      className="mt-4 grid gap-6 border-t border-[var(--line)] pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        void send(row.status === "approved" ? "save" : "submit");
      }}
    >
      {locked ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm">{t("lockedNote")}</p> : null}
      {GROUPS.map((g) => (
        <fieldset key={g.key} disabled={locked} className="grid gap-3 sm:grid-cols-2">
          <legend className="font-display mb-2 text-lg font-semibold">{t(`group.${g.key}`)}</legend>
          {g.key === "category" ? (
            <div className="sm:col-span-2">
              <p className="mb-1.5 text-sm font-medium">{t("categories")} *</p>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => {
                  const on = profile.categories?.includes(c.id) ?? false;
                  return (
                    <label
                      key={c.id}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium ${on ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--cream)]" : "border-[var(--line)] bg-white"}`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={on}
                        onChange={() =>
                          setProfile((p) => ({
                            ...p,
                            categories: on ? p.categories?.filter((x) => x !== c.id) : [...(p.categories ?? []), c.id],
                          }))
                        }
                      />
                      {c.name}
                    </label>
                  );
                })}
              </div>
              {showMissing && missing.categories ? <p className="mt-1 text-xs text-[var(--sale)]">{t("requiredField")}</p> : null}
            </div>
          ) : null}
          {g.fields.map((f) => {
            const long = LONG.includes(f);
            const props = {
              value: profile[f] ?? "",
              onChange: (e: { target: { value: string } }) => setProfile((p) => ({ ...p, [f]: e.target.value })),
              maxLength: 500,
              className: `${inputClass} w-full disabled:opacity-70`,
            };
            return (
              <label key={f} className={`grid content-start gap-1 text-sm ${long ? "sm:col-span-2" : ""}`}>
                <span className="font-medium">
                  {t(`field.${f}`)}
                  {required.includes(f) ? " *" : ""}
                </span>
                {long ? (
                  <textarea rows={2} {...props} />
                ) : (
                  <input
                    {...props}
                    type={f === "contactEmail" || f === "ownerEmail" ? "email" : f === "mapUrl" ? "url" : "text"}
                    placeholder={f === "cnic" ? "42101-1234567-1" : f === "mapUrl" ? "https://maps.google.com/…" : undefined}
                  />
                )}
                {showMissing && missing.fields.includes(f) ? <span className="text-xs text-[var(--sale)]">{t("requiredField")}</span> : null}
              </label>
            );
          })}
        </fieldset>
      ))}

      <section>
        <h3 className="font-display text-lg font-semibold">{t("group.documents")}</h3>
        <p className="mb-2 text-xs text-[var(--muted)]">{t("docsPrivate")}</p>
        <ul className="mb-3 grid gap-1 text-sm">
          {REQUIRED_DOCS[row.type].map((any) => {
            const have = !missing.docs.includes(any);
            return (
              <li key={any.join()} className={have ? "text-[var(--teal)]" : showMissing ? "text-[var(--sale)]" : ""}>
                {have ? "✓" : "○"} {any.map((d) => t(`doc.${d}`)).join(` ${t("or")} `)} *
              </li>
            );
          })}
        </ul>
        {row.documents.length ? (
          <ul className="mb-3 grid gap-2">
            {row.documents.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm">
                <a href={`/api/seller-documents/${d.id}`} target="_blank" rel="noopener" className="min-w-0 truncate font-medium text-[var(--teal)] hover:underline">
                  {t(`doc.${d.kind}`)} · {d.fileName}
                </a>
                {canRemoveDocs ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="text-xs font-semibold text-[var(--sale)]"
                    onClick={() => void run(() => apiSend<SellerBusiness>("DELETE", `/api/seller-documents/${d.id}`), t("docRemoved"))}
                  >
                    {t("remove")}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {!locked ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as DocKind)}
              aria-label={t("docKind")}
              className={inputClass}
            >
              {DOC_KINDS.map((d) => (
                <option key={d} value={d}>
                  {t(`doc.${d}`)}
                </option>
              ))}
            </select>
            <label className={`${ghostBtn} cursor-pointer ${busy ? "opacity-50" : ""}`}>
              {t("chooseFile")}
              <input
                type="file"
                className="sr-only"
                disabled={busy}
                accept="application/pdf,image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <span className="text-xs text-[var(--muted)]">{t("fileRules")}</span>
          </div>
        ) : null}
      </section>

      {!locked ? (
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={primaryBtn} disabled={busy}>
            {row.status === "approved" ? t("saveChanges") : t("submitApproval")}
          </button>
          {row.status !== "approved" ? (
            <button type="button" className={ghostBtn} disabled={busy} onClick={() => void send("save")}>
              {t("saveLater")}
            </button>
          ) : null}
        </div>
      ) : null}
      {row.status === "approved" ? <p className="-mt-3 text-xs text-[var(--muted)]">{t("approvedEditNote")}</p> : null}
    </form>
  );
}
