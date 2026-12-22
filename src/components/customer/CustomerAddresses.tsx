"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/components/providers/AuthProvider";
import { useCustomer } from "@/components/providers/CustomerProvider";
import { ADDRESS_TYPES, PROVINCES, type AddressType, type CustomerAddress } from "@/lib/customer";
import { AuthButton, AuthField } from "@/components/auth/AuthField";
import { PremiumLoader } from "@/components/ui/PremiumLoader";
import { useToast } from "@/components/ui/Toaster";
import { fieldClass } from "./CustomerProfile";
import { CustomerShell } from "./CustomerShell";

export function CustomerAddresses() {
  const t = useTranslations("Customer");
  const tm = useTranslations("Member");
  const { user } = useAuth();
  const { addresses, saveAddress, removeAddress, ready } = useCustomer();
  const [editing, setEditing] = useState<CustomerAddress | null>(null);
  const toast = useToast();

  if (!user) return null;

  function startNew() {
    setEditing({
      id: `addr-${Date.now()}`,
      label: tm("types.home"),
      type: "home",
      fullName: user?.name ?? "",
      phone: user?.phone ?? "",
      line1: "",
      line2: "",
      city: user?.city ?? "",
      district: "",
      province: "",
      postalCode: "",
      isDefault: addresses.length === 0,
    });
  }

  /** The label follows the type until the customer writes their own. */
  function setType(type: AddressType) {
    if (!editing) return;
    const own = editing.label.trim() !== "" && !ADDRESS_TYPES.some((x) => tm(`types.${x}`) === editing.label);
    setEditing({ ...editing, type, label: own ? editing.label : tm(`types.${type}`) });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    if (!editing.line1.trim() || !editing.city.trim()) return;
    void saveAddress(editing)
      .then(() => setEditing(null))
      .catch((err) => toast.error(err instanceof Error ? err.message : t("saveFailed")));
  }

  return (
    <CustomerShell title={t("addressesTitle")} subtitle={t("addressesSub")}>
      {!ready ? (
        <PremiumLoader variant="panel" label={t("loading")} />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--muted)]">{t("addressesCount", { count: addresses.length })}</p>
            <button
              type="button"
              onClick={startNew}
              className="rounded-full bg-[var(--ink)] px-4 py-2 text-sm font-semibold text-[var(--cream)] hover:bg-[var(--teal)]"
            >
              {t("addAddress")}
            </button>
          </div>

          <ul className="mb-6 grid gap-3">
            {addresses.map((addr) => (
              <li key={addr.id} className="rounded-xl border border-[var(--line)] bg-[var(--cream)]/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      {addr.label}
                      {addr.type && tm(`types.${addr.type}`) !== addr.label ? <span className="ms-2 text-xs font-normal text-[var(--muted)]">{tm(`types.${addr.type}`)}</span> : null}
                      {addr.isDefault ? (
                        <span className="ms-2 rounded-full bg-[var(--teal-soft)] px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide text-[var(--teal)]">
                          {t("default")}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {addr.fullName} · {addr.phone}
                      <br />
                      {addr.line1}
                      {addr.line2 ? `, ${addr.line2}` : ""}
                      <br />
                      {[addr.district && addr.district.trim().toLowerCase() !== addr.city.trim().toLowerCase() ? tm("districtOf", { name: addr.district }) : "", addr.city, [addr.province, addr.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="text-sm font-semibold text-[var(--teal)]"
                      onClick={() => setEditing(addr)}
                    >
                      {t("edit")}
                    </button>
                    <button
                      type="button"
                      className="text-sm font-semibold text-[var(--sale)]"
                      onClick={() =>
                        void removeAddress(addr.id).catch((err) =>
                          toast.error(err instanceof Error ? err.message : t("saveFailed")),
                        )
                      }
                    >
                      {t("remove")}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {editing ? (
            <form className="grid max-w-xl gap-3 rounded-xl border border-[var(--line)] bg-white p-4" onSubmit={onSubmit}>
              <h3 className="font-display text-lg font-semibold">{t("editAddress")}</h3>
              <AuthField label={tm("addressType")}>
                <select value={editing.type ?? "shipping"} onChange={(e) => setType(e.target.value as AddressType)} className={fieldClass}>
                  {ADDRESS_TYPES.map((x) => (
                    <option key={x} value={x}>
                      {tm(`types.${x}`)}
                    </option>
                  ))}
                </select>
              </AuthField>
              <AuthField
                label={t("label")}
                required
                maxLength={40}
                value={editing.label}
                onChange={(e) => setEditing({ ...editing, label: e.target.value })}
              />
              <AuthField
                label={t("fullName")}
                value={editing.fullName}
                onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
              />
              <AuthField
                label={t("phone")}
                value={editing.phone}
                onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              />
              <AuthField
                label={t("line1")}
                value={editing.line1}
                onChange={(e) => setEditing({ ...editing, line1: e.target.value })}
                required
              />
              <AuthField
                label={t("line2")}
                value={editing.line2 ?? ""}
                onChange={(e) => setEditing({ ...editing, line2: e.target.value })}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <AuthField
                  label={t("city")}
                  value={editing.city}
                  onChange={(e) => setEditing({ ...editing, city: e.target.value })}
                  required
                />
                <AuthField label={tm("district")} value={editing.district ?? ""} maxLength={80} onChange={(e) => setEditing({ ...editing, district: e.target.value })} />
                <AuthField label={t("province")}>
                  <select required value={editing.province} onChange={(e) => setEditing({ ...editing, province: e.target.value })} className={fieldClass}>
                    <option value="">{tm("choose")}</option>
                    {/* An older address may have a province typed by hand */}
                    {editing.province && !(PROVINCES as readonly string[]).includes(editing.province) ? <option value={editing.province}>{editing.province}</option> : null}
                    {PROVINCES.map((x) => (
                      <option key={x} value={x}>
                        {tm(`provinces.${x}`)}
                      </option>
                    ))}
                  </select>
                </AuthField>
                <AuthField label={tm("postalCode")} value={editing.postalCode ?? ""} inputMode="numeric" pattern="[0-9]{5}" title={tm("postalHint")} maxLength={5} placeholder="79200" onChange={(e) => setEditing({ ...editing, postalCode: e.target.value })} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={editing.isDefault}
                  onChange={(e) => setEditing({ ...editing, isDefault: e.target.checked })}
                />
                {t("makeDefault")}
              </label>
              <div className="flex max-w-sm gap-2">
                <AuthButton type="submit">{t("saveAddress")}</AuthButton>
                <AuthButton type="button" variant="ghost" onClick={() => setEditing(null)}>
                  {t("cancel")}
                </AuthButton>
              </div>
            </form>
          ) : null}
        </>
      )}
    </CustomerShell>
  );
}
