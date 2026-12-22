"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { apiPost } from "@/lib/api-client";
import { useToast } from "@/components/ui/Toaster";
import { inputClass, ghostBtn, primaryBtn } from "@/components/admin/AdminBits";

const REASONS = ["damaged", "wrong_item", "not_as_described", "changed_mind", "other"] as const;
const MAX_IMAGE_BYTES = 1_400_000;

export function ReturnRequestForm({
  orderId,
  onDone,
  onCancel,
}: {
  orderId: string;
  onDone: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations("Customer");
  const to = useTranslations("Ops");
  const [wants, setWants] = useState<"refund" | "replacement">("refund");
  const toast = useToast();
  const [reason, setReason] = useState<(typeof REASONS)[number]>("damaged");
  const [details, setDetails] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function pickImage(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
      setError(t("returnImageTooBig"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.readAsDataURL(file);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (details.trim().length < 10) {
      setError(t("returnDetailsShort"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await apiPost("/api/returns", {
        order: orderId,
        reason,
        wants,
        details: details.trim(),
        ...(image ? { imageDataUrl: image } : {}),
      });
      toast.success(t("returnRequested"));
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-[var(--line)] bg-white/80 p-3">
      <p className="text-sm font-semibold">{t("returnFormTitle", { id: orderId })}</p>
      <label className="grid gap-1 text-xs font-medium">
        {t("returnReason")}
        <select value={reason} onChange={(e) => setReason(e.target.value as typeof reason)} className={inputClass}>
          {REASONS.map((r) => (
            <option key={r} value={r}>
              {t(`returnReasons.${r}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs font-medium">
        {to("iWant")}
        <select value={wants} onChange={(e) => setWants(e.target.value as typeof wants)} className={inputClass}>
          <option value="refund">{to("wants_refund")}</option>
          <option value="replacement">{to("wants_replacement")}</option>
        </select>
      </label>
      <label className="grid gap-1 text-xs font-medium">
        {t("returnDetails")}
        <textarea
          rows={3}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          className={inputClass}
          placeholder={t("returnDetailsHint")}
        />
      </label>
      <label className="grid gap-1 text-xs font-medium">
        {t("returnPhoto")}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => pickImage(e.target.files?.[0])}
          className="text-xs"
        />
      </label>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" className="h-20 w-20 rounded-lg object-cover" />
      ) : null}
      {error ? <p className="text-xs text-[var(--sale)]">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryBtn}>
          {t("returnSubmit")}
        </button>
        <button type="button" onClick={onCancel} className={ghostBtn}>
          {t("cancelAction")}
        </button>
      </div>
    </form>
  );
}
