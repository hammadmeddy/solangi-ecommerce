"use client";

import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";

export function AuthField({
  label,
  hint,
  children,
  ...props
}: {
  label: string;
  hint?: string;
  children?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = props.id ?? props.name;
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium text-[var(--ink)]">{label}</span>
      {children ?? (
        <input
          {...props}
          id={id}
          className="rounded-xl border border-[var(--line)] bg-[var(--cream)] px-3.5 py-3 outline-none transition focus:border-[var(--teal)] focus:bg-white"
        />
      )}
      {hint ? <span className="text-xs text-[var(--muted)]">{hint}</span> : null}
    </label>
  );
}

export function AuthButton({
  children,
  variant = "primary",
  busy = false,
  ...props
}: {
  children: ReactNode;
  variant?: "primary" | "ghost";
  busy?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const styles =
    variant === "primary"
      ? "bg-[var(--ink)] text-[var(--cream)] hover:bg-[var(--teal)]"
      : "border border-[var(--line)] bg-transparent text-[var(--ink)] hover:border-[var(--teal)] hover:text-[var(--teal)]";
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={`inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition disabled:opacity-60 ${styles} ${props.className ?? ""}`}
    >
      {busy ? (
        <span className={variant === "primary" ? "premium-spinner" : "premium-spinner premium-spinner--ink"} aria-hidden="true" />
      ) : null}
      {children}
    </button>
  );
}

/** Password input with a show/hide button. */
export function PasswordField({
  label,
  hint,
  showLabel,
  hideLabel,
  ...props
}: {
  label: string;
  hint?: string;
  showLabel: string;
  hideLabel: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  const id = props.id ?? props.name;
  return (
    <div className="grid gap-1.5 text-sm">
      <label htmlFor={id} className="font-medium text-[var(--ink)]">
        {label}
      </label>
      <span className="relative">
        <input
          {...props}
          id={id}
          type={visible ? "text" : "password"}
          className="w-full rounded-xl border border-[var(--line)] bg-[var(--cream)] py-3 pe-12 ps-3.5 outline-none transition focus:border-[var(--teal)] focus:bg-white"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? hideLabel : showLabel}
          aria-pressed={visible}
          className="absolute inset-y-0 end-0 grid w-11 place-items-center rounded-e-xl text-[var(--muted)] hover:text-[var(--ink)]"
        >
          {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </span>
      {hint ? <span className="text-xs text-[var(--muted)]">{hint}</span> : null}
    </div>
  );
}
