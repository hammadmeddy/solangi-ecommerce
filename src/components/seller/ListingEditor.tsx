"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { apiSend } from "@/lib/api-client";
import { readDataUrl } from "@/lib/read-file";
import { useAuth } from "@/components/providers/AuthProvider";
import { useCurrency } from "@/components/providers/CurrencyProvider";
import { useSeller } from "@/components/providers/SellerProvider";
import { useToast } from "@/components/ui/Toaster";
import { ghostBtn, inputClass, primaryBtn } from "@/components/admin/AdminBits";
import { CATEGORIES } from "@/lib/categories";
import { BULK_MODELS, CONDITIONS, MODEL_KINDS, SERVICE_PRICING, type ModelId } from "@/lib/marketplace";
import type { PriceTier } from "@/lib/pricing";
import { autosave, type ListingDraft } from "./listing-draft";

const STEPS = ["basics", "price", "photos", "details", "models"] as const;
const MAX_IMAGE_BYTES = 1_500_000;
const MAX_IMAGES = 8;

function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`grid content-start gap-1 text-sm ${wide ? "sm:col-span-2" : ""}`}>
      <span className="font-medium">{label}</span>
      {children}
      {hint ? <span className="text-xs text-[var(--muted)]">{hint}</span> : null}
    </label>
  );
}

const numOrNull = (v: string) => (v === "" ? null : Math.max(0, Math.floor(Number(v) || 0)));

/** Cheaper prices for larger quantities. */
function TierEditor({ tiers, onChange }: { tiers: PriceTier[]; onChange: (t: PriceTier[]) => void }) {
  const t = useTranslations("Listing");
  const set = (i: number, patch: Partial<PriceTier>) => onChange(tiers.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  return (
    <div className="sm:col-span-2">
      <p className="text-sm font-medium">{t("tiers")}</p>
      <p className="mb-2 text-xs text-[var(--muted)]">{t("tiersHint")}</p>
      <ul className="grid gap-2">
        {tiers.map((tier, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <input type="number" min={2} aria-label={t("tierFrom")} placeholder={t("tierFrom")} value={tier.minQty || ""} onChange={(e) => set(i, { minQty: numOrNull(e.target.value) ?? 0 })} className={`${inputClass} w-32`} />
            <input type="number" min={1} aria-label={t("tierPrice")} placeholder={t("tierPrice")} value={tier.pricePkr || ""} onChange={(e) => set(i, { pricePkr: numOrNull(e.target.value) ?? 0 })} className={`${inputClass} w-36`} />
            <button type="button" className="text-xs font-semibold text-[var(--sale)]" onClick={() => onChange(tiers.filter((_, n) => n !== i))}>
              {t("remove")}
            </button>
          </li>
        ))}
      </ul>
      {tiers.length < 8 ? (
        <button type="button" className="mt-2 text-sm font-semibold text-[var(--teal)]" onClick={() => onChange([...tiers, { minQty: 0, pricePkr: 0 }])}>
          + {t("addTier")}
        </button>
      ) : null}
    </div>
  );
}

/** A sale runs from the start of the first day to the end of the last, in the seller's time. */
const dayToIso = (day: string, end: boolean) => (day ? new Date(`${day}T${end ? "23:59:59" : "00:00:00"}`).toISOString() : null);
function isoToDay(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Sections D1, D3–D6 and D9: adds or edits a product or service, step by step. */
export function ListingEditor({ initial, models, onClose }: { initial: ListingDraft; models: ModelId[]; onClose: () => void }) {
  const t = useTranslations("Listing");
  const tm = useTranslations("Market");
  const ts = useTranslations("Seller");
  const { user } = useAuth();
  const { format } = useCurrency();
  const { saveListing } = useSeller();
  const toast = useToast();
  const [d, setD] = useState(initial);
  const [touched, setTouched] = useState(false);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const userId = user?.id ?? "";
  const service = d.kind === "service";
  const choices = models.includes(d.model) ? models : [d.model, ...models];

  function patch(p: Partial<ListingDraft>) {
    setTouched(true);
    setD((cur) => ({ ...cur, ...p }));
  }
  const detail = (p: Partial<ListingDraft["details"]>) => patch({ details: { ...d.details, ...p } });

  useEffect(() => {
    if (!touched || !userId) return;
    const timer = setTimeout(() => autosave.write(userId, d), 600);
    return () => clearTimeout(timer);
  }, [d, touched, userId]);

  function setModel(model: ModelId) {
    const kind = MODEL_KINDS[model].includes(d.kind) ? d.kind : MODEL_KINDS[model][0];
    patch({
      model,
      kind,
      categoryId: kind === "service" && d.kind !== "service" ? "services" : d.categoryId,
      priceTiers: BULK_MODELS.includes(model) ? d.priceTiers : [],
      offers: d.offers.filter((o) => o.model !== model && MODEL_KINDS[o.model].includes(kind)),
    });
  }

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    const added: string[] = [];
    try {
      for (const file of [...files].slice(0, MAX_IMAGES - d.images.length)) {
        if (file.size > MAX_IMAGE_BYTES) {
          setError(ts("imageTooBig"));
          continue;
        }
        const res = await apiSend<{ url: string }>("POST", "/api/seller/uploads", { dataUrl: await readDataUrl(file) });
        added.push(res.url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : ts("saveFailed"));
    } finally {
      if (added.length) patch({ images: [...d.images, ...added] });
      setBusy(false);
    }
  }

  function movePhoto(i: number, to: number) {
    const images = [...d.images];
    const [url] = images.splice(i, 1);
    images.splice(to, 0, url);
    patch({ images });
  }

  function problem(): [number, string] | null {
    if (!d.name.trim()) return [0, t("needName")];
    if (d.pricePkr < 1) return [1, t("needPrice")];
    if (d.salePricePkr != null && d.salePricePkr >= d.pricePkr) return [1, t("saleTooHigh")];
    if (d.offers.some((o) => o.pricePkr < 1)) return [4, t("needPrice")];
    return null;
  }

  async function save(draft: boolean) {
    const p = problem();
    if (p) {
      setStep(p[0]);
      setError(p[1]);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { status: _status, ...body } = d;
      const fill = (tiers: PriceTier[]) => tiers.filter((x) => x.minQty > 0 && x.pricePkr > 0);
      const saved = await saveListing({
        ...body,
        priceTiers: fill(d.priceTiers),
        offers: d.offers.map((o) => ({ ...o, priceTiers: fill(o.priceTiers) })),
        details: { ...d.details, specs: d.details.specs.filter((s) => s.name.trim() && s.value.trim()) },
        draft,
      });
      autosave.clear(userId);
      toast.success(saved.status === "pending" ? ts("sentForReview") : saved.status === "draft" ? ts("savedDraft") : ts("savedLive"));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : ts("saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  const text = (value: string, onChange: (v: string) => void, max = 80, placeholder?: string) => (
    <input value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={inputClass} />
  );
  const number = (value: number | null, onChange: (v: number | null) => void, placeholder?: string, min = 0) => (
    <input type="number" inputMode="numeric" min={min} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(numOrNull(e.target.value))} className={inputClass} />
  );
  const otherModels = models.filter((m) => m !== d.model && MODEL_KINDS[m].includes(d.kind));

  return (
    <form
      className="mb-6 rounded-xl border border-[var(--line)] bg-white p-4 md:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (step < STEPS.length - 1) setStep(step + 1);
        else void save(false);
      }}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">{d.id ? ts("editListing") : ts("addListing")}</h2>
        <span className="text-xs text-[var(--muted)]">{t("autosaved")}</span>
      </div>
      <ol className="mb-5 flex flex-wrap gap-1.5">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => setStep(i)}
              aria-current={i === step ? "step" : undefined}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${i === step ? "bg-[var(--ink)] text-[var(--cream)]" : "border border-[var(--line)] text-[var(--ink-soft)]"}`}
            >
              {i + 1}. {t(`step.${s}`)}
            </button>
          </li>
        ))}
      </ol>
      {d.status === "rejected" ? <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-[var(--sale)]">{ts("rejectedFixHint")}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {step === 0 ? (
          <>
            <Field label={`${tm("modelLabel")} *`} hint={tm(`model.${d.model}.body`)} wide={MODEL_KINDS[d.model].length === 1}>
              <select value={d.model} onChange={(e) => setModel(e.target.value as ModelId)} className={inputClass}>
                {choices.map((m) => (
                  <option key={m} value={m}>
                    {tm(`model.${m}.name`)}
                  </option>
                ))}
              </select>
            </Field>
            {MODEL_KINDS[d.model].length > 1 ? (
              <Field label={t("kind")}>
                <select
                  value={d.kind}
                  onChange={(e) => {
                    const kind = e.target.value as ListingDraft["kind"];
                    patch({ kind, categoryId: kind === "service" ? "services" : d.categoryId === "services" ? "computers" : d.categoryId, offers: d.offers.filter((o) => MODEL_KINDS[o.model].includes(kind)) });
                  }}
                  className={inputClass}
                >
                  <option value="product">{t("kindProduct")}</option>
                  <option value="service">{t("kindService")}</option>
                </select>
              </Field>
            ) : null}
            <Field label={`${service ? t("serviceName") : ts("productName")} *`} wide>
              {text(d.name, (name) => patch({ name }), 120)}
            </Field>
            <Field label={`${ts("category")} *`}>
              <select value={d.categoryId} onChange={(e) => patch({ categoryId: e.target.value })} className={inputClass}>
                {CATEGORIES.filter((c) => service || c.id !== "services").map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("subcategory")}>{text(d.details.subcategory, (subcategory) => detail({ subcategory }), 60)}</Field>
            {!service ? (
              <Field label={t("condition")}>
                <select value={d.condition ?? ""} onChange={(e) => patch({ condition: (e.target.value || null) as ListingDraft["condition"] })} className={inputClass}>
                  <option value="">—</option>
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {t(`conditionType.${c}`)}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <Field label={ts("description")} wide>
              <textarea rows={4} maxLength={2000} value={d.description} onChange={(e) => patch({ description: e.target.value })} className={inputClass} />
            </Field>
          </>
        ) : null}

        {step === 1 ? (
          <>
            {service ? (
              <Field label={t("pricing")}>
                <select value={d.details.pricing} onChange={(e) => detail({ pricing: e.target.value as (typeof SERVICE_PRICING)[number] })} className={inputClass}>
                  {SERVICE_PRICING.map((p) => (
                    <option key={p} value={p}>
                      {t(`pricingType.${p}`)}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <Field label={`${t("regularPrice")} *`} hint={ts("reviewRule")}>
              {number(d.pricePkr || null, (v) => patch({ pricePkr: v ?? 0 }), "0", 1)}
            </Field>
            <Field
              label={t("salePrice")}
              hint={d.salePricePkr && d.salePricePkr < d.pricePkr ? t("saleOff", { pct: Math.round((1 - d.salePricePkr / d.pricePkr) * 100) }) : t("saleHint")}
            >
              {number(d.salePricePkr, (v) => patch({ salePricePkr: v || null }))}
            </Field>
            {d.salePricePkr ? (
              <>
                <Field label={t("saleFrom")}>
                  <input type="date" value={isoToDay(d.saleStartsAt)} onChange={(e) => patch({ saleStartsAt: dayToIso(e.target.value, false) })} className={inputClass} />
                </Field>
                <Field label={t("saleTo")}>
                  <input type="date" value={isoToDay(d.saleEndsAt)} onChange={(e) => patch({ saleEndsAt: dayToIso(e.target.value, true) })} className={inputClass} />
                </Field>
              </>
            ) : null}
            {!service ? (
              <>
                <Field label={`${ts("stock")} *`}>{number(d.stock, (v) => patch({ stock: v ?? 0 }))}</Field>
                <Field label={t("lowStock")} hint={t("lowStockHint")}>
                  {number(d.lowStockAt, (v) => patch({ lowStockAt: v }))}
                </Field>
                <Field label={t("sku")} hint={t("skuHint")}>
                  {text(d.sku, (sku) => patch({ sku }), 60)}
                </Field>
              </>
            ) : null}
            <Field label={ts("minQty")}>{number(d.minQty, (v) => patch({ minQty: v || null }), "1", 1)}</Field>
            <Field label={ts("maxQty")}>{number(d.maxQty, (v) => patch({ maxQty: v || null }), ts("maxQtyNone"), 1)}</Field>
            {BULK_MODELS.includes(d.model) ? <TierEditor tiers={d.priceTiers} onChange={(priceTiers) => patch({ priceTiers })} /> : null}
          </>
        ) : null}

        {step === 2 ? (
          <div className="sm:col-span-2">
            <p className="mb-3 text-sm text-[var(--muted)]">{t("photosHint", { max: MAX_IMAGES })}</p>
            {d.images.length ? (
              <ul className="mb-4 flex flex-wrap gap-3">
                {d.images.map((url, i) => (
                  <li key={url} className="w-28 text-center text-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" className={`h-28 w-28 rounded-lg border-2 object-cover ${i === 0 ? "border-[var(--teal)]" : "border-[var(--line)]"}`} />
                    <span className="mt-1 flex items-center justify-center gap-2 font-semibold">
                      {i > 0 ? (
                        <button type="button" aria-label={t("moveEarlier")} onClick={() => movePhoto(i, i - 1)}>
                          <span className="inline-block rtl:rotate-180">←</span>
                        </button>
                      ) : null}
                      <button type="button" className="text-[var(--sale)]" onClick={() => patch({ images: d.images.filter((x) => x !== url) })}>
                        {t("remove")}
                      </button>
                      {i < d.images.length - 1 ? (
                        <button type="button" aria-label={t("moveLater")} onClick={() => movePhoto(i, i + 1)}>
                          <span className="inline-block rtl:rotate-180">→</span>
                        </button>
                      ) : null}
                    </span>
                    {i === 0 ? (
                      <span className="text-[var(--teal)]">{t("mainPhoto")}</span>
                    ) : (
                      <button type="button" className="text-[var(--teal)]" onClick={() => movePhoto(i, 0)}>
                        {t("makeMain")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            {d.images.length < MAX_IMAGES ? (
              <label className={`${ghostBtn} inline-block cursor-pointer ${busy ? "opacity-50" : ""}`}>
                {busy ? t("uploading") : t("addPhotos")}
                <input
                  type="file"
                  multiple
                  disabled={busy}
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  onChange={(e) => {
                    void addPhotos(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            ) : null}
            <div className="mt-5 max-w-md">
              <Field label={t("videoUrl")} hint={t("videoHint")}>
                {text(d.details.videoUrl, (videoUrl) => detail({ videoUrl: videoUrl.trim() }), 300, "https://youtube.com/…")}
              </Field>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <>
            {service ? (
              <>
                <Field label={t("serviceArea")}>{text(d.serviceArea, (serviceArea) => patch({ serviceArea }), 120)}</Field>
                <Field label={t("duration")}>{text(d.details.duration, (duration) => detail({ duration }), 60)}</Field>
                <Field label={t("hours")}>{text(d.details.hours, (hours) => detail({ hours }), 80)}</Field>
                <Field label={t("booking")}>{text(d.details.booking, (booking) => detail({ booking }), 300)}</Field>
                <Field label={t("terms")} wide>
                  <textarea rows={3} maxLength={1000} value={d.details.terms} onChange={(e) => detail({ terms: e.target.value })} className={inputClass} />
                </Field>
              </>
            ) : (
              <>
                {(["brand", "manufacturer", "modelNumber", "origin", "weight", "dimensions"] as const).map((k) => (
                  <Field key={k} label={t(k)}>
                    {text(d.details[k], (v) => detail({ [k]: v }), k === "weight" ? 40 : k === "origin" || k === "dimensions" ? 60 : 80)}
                  </Field>
                ))}
                <Field label={t("deliveryDays")}>{text(d.details.deliveryDays, (deliveryDays) => detail({ deliveryDays }), 40, t("deliveryDaysExample"))}</Field>
                <Field label={t("deliveryAreas")}>{text(d.details.deliveryAreas, (deliveryAreas) => detail({ deliveryAreas }), 160, t("deliveryAreasExample"))}</Field>
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" checked={d.details.pickup} onChange={(e) => detail({ pickup: e.target.checked })} className="h-4 w-4 accent-[var(--teal)]" />
                  {t("pickupOffer")}
                </label>
              </>
            )}
            <div className="sm:col-span-2">
              <p className="text-sm font-medium">{t("specs")}</p>
              <p className="mb-2 text-xs text-[var(--muted)]">{t("specsHint")}</p>
              <ul className="grid gap-2">
                {d.details.specs.map((s, i) => {
                  const set = (p: Partial<typeof s>) => detail({ specs: d.details.specs.map((x, n) => (n === i ? { ...x, ...p } : x)) });
                  return (
                    <li key={i} className="flex flex-wrap items-center gap-2">
                      <input value={s.name} maxLength={60} aria-label={t("specName")} placeholder={t("specName")} onChange={(e) => set({ name: e.target.value })} className={`${inputClass} w-40`} />
                      <input value={s.value} maxLength={200} aria-label={t("specValue")} placeholder={t("specValue")} onChange={(e) => set({ value: e.target.value })} className={`${inputClass} min-w-0 flex-1`} />
                      <button type="button" className="text-xs font-semibold text-[var(--sale)]" onClick={() => detail({ specs: d.details.specs.filter((_, n) => n !== i) })}>
                        {t("remove")}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {d.details.specs.length < 20 ? (
                <button type="button" className="mt-2 text-sm font-semibold text-[var(--teal)]" onClick={() => detail({ specs: [...d.details.specs, { name: "", value: "" }] })}>
                  + {t("addSpec")}
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {step === 4 ? (
          <div className="grid gap-4 sm:col-span-2">
            <p className="text-sm text-[var(--muted)]">{otherModels.length ? t("otherModelsHint") : t("otherModelsNone")}</p>
            {otherModels.map((m) => {
              const offer = d.offers.find((o) => o.model === m);
              const set = (p: Partial<NonNullable<typeof offer>>) => patch({ offers: d.offers.map((o) => (o.model === m ? { ...o, ...p } : o)) });
              return (
                <div key={m} className="rounded-xl border border-[var(--line)] p-3">
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(offer)}
                      className="h-4 w-4 accent-[var(--teal)]"
                      onChange={(e) =>
                        patch({
                          offers: e.target.checked
                            ? [...d.offers, { model: m, pricePkr: d.pricePkr, minQty: m === "b2b" ? 10 : null, maxQty: null, priceTiers: [] }]
                            : d.offers.filter((o) => o.model !== m),
                        })
                      }
                    />
                    {tm(`model.${m}.name`)}
                  </label>
                  {offer ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <Field label={`${ts("pricePkr")} *`}>{number(offer.pricePkr || null, (v) => set({ pricePkr: v ?? 0 }), "0", 1)}</Field>
                      <Field label={ts("minQty")}>{number(offer.minQty, (v) => set({ minQty: v || null }), "1", 1)}</Field>
                      <Field label={ts("maxQty")}>{number(offer.maxQty, (v) => set({ maxQty: v || null }), ts("maxQtyNone"), 1)}</Field>
                      {BULK_MODELS.includes(m) ? <TierEditor tiers={offer.priceTiers} onChange={(priceTiers) => set({ priceTiers })} /> : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
            <div className="rounded-xl bg-[var(--mist)]/50 p-3 text-sm">
              <p className="font-semibold">{d.name || "—"}</p>
              <p className="text-[var(--muted)]">
                {tm(`model.${d.model}.short`)} · {format(d.salePricePkr || d.pricePkr)} · {t("photoCount", { n: d.images.length })}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">{ts("reviewHint")}</p>
            </div>
          </div>
        ) : null}
      </div>

      {error ? <p role="alert" className="mt-4 text-sm font-medium text-[var(--sale)]">{error}</p> : null}
      <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--line)] pt-4">
        {step > 0 ? (
          <button type="button" className={ghostBtn} onClick={() => setStep(step - 1)}>
            {t("back")}
          </button>
        ) : null}
        {/* Separate keys: the button must not turn into "submit" under the pointer of someone clicking Next. */}
        {step < STEPS.length - 1 ? (
          <button key="next" type="submit" className={primaryBtn}>
            {t("next")}
          </button>
        ) : (
          <button key="submit" type="submit" className={primaryBtn} disabled={busy}>
            {ts("submitListing")}
          </button>
        )}
        <button type="button" className={ghostBtn} disabled={busy} onClick={() => void save(true)}>
          {ts("saveDraft")}
        </button>
        <button
          type="button"
          className={ghostBtn}
          onClick={() => {
            autosave.clear(userId);
            onClose();
          }}
        >
          {ts("cancel")}
        </button>
      </div>
    </form>
  );
}
