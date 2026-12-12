"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";

type Tone = "default" | "danger";

export type ConfirmOptions = {
  /** Bold first line, e.g. "Cancel this order?" */
  title?: string;
  /** Longer explanation under the title (or the only text when there is no title). */
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger: red confirm button, and Cancel gets the focus first. */
  tone?: Tone;
};

export type PromptOptions = ConfirmOptions & {
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  /** The confirm button stays disabled until this many non-space characters are typed. */
  minLength?: number;
  /** Several lines (notes, reasons). Default true. */
  multiline?: boolean;
};

type Request =
  | { id: number; kind: "confirm"; opts: ConfirmOptions; resolve: (ok: boolean) => void }
  | { id: number; kind: "prompt"; opts: PromptOptions; resolve: (value: string | null) => void };

let nextId = 1;

type DialogApi = {
  /** Resolves true when the person confirms, false when they cancel. */
  confirm: (opts: ConfirmOptions | string) => Promise<boolean>;
  /** Resolves the trimmed text, or null when the person cancels. */
  prompt: (opts: PromptOptions | string) => Promise<string | null>;
};

const DialogContext = createContext<DialogApi | null>(null);

/** The site's own confirm / text-entry pop-up, used instead of the browser's confirm() and prompt(). */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Request[]>([]);

  const confirm = useCallback(
    (opts: ConfirmOptions | string) =>
      new Promise<boolean>((resolve) => {
        const o = typeof opts === "string" ? { message: opts } : opts;
        setQueue((q) => [...q, { id: nextId++, kind: "confirm", opts: o, resolve }]);
      }),
    [],
  );

  const prompt = useCallback(
    (opts: PromptOptions | string) =>
      new Promise<string | null>((resolve) => {
        const o = typeof opts === "string" ? { message: opts } : opts;
        setQueue((q) => [...q, { id: nextId++, kind: "prompt", opts: o, resolve }]);
      }),
    [],
  );

  const api = useMemo(() => ({ confirm, prompt }), [confirm, prompt]);
  const current = queue[0];

  const finish = useCallback(
    (result: boolean | string | null) => {
      if (!current) return;
      if (current.kind === "confirm") current.resolve(result === true);
      else current.resolve(typeof result === "string" ? result : null);
      setQueue((q) => q.slice(1));
    },
    [current],
  );

  return (
    <DialogContext.Provider value={api}>
      {children}
      {current ? <DialogView key={current.id} request={current} onDone={finish} /> : null}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error("useDialog must be used within DialogProvider");
  return ctx;
}

function DialogView({
  request,
  onDone,
}: {
  request: Request;
  onDone: (result: boolean | string | null) => void;
}) {
  const t = useTranslations("Dialog");
  const { opts } = request;
  const isPrompt = request.kind === "prompt";
  const p = opts as PromptOptions;
  const danger = opts.tone === "danger";
  const [value, setValue] = useState(isPrompt ? p.defaultValue ?? "" : "");
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const fieldId = useId();

  const minLength = isPrompt ? p.minLength ?? 0 : 0;
  const tooShort = isPrompt && value.trim().length < minLength;

  const cancel = useCallback(() => onDone(isPrompt ? null : false), [onDone, isPrompt]);
  const accept = useCallback(() => {
    if (tooShort) return;
    onDone(isPrompt ? value.trim() : true);
  }, [onDone, isPrompt, value, tooShort]);

  useEffect(() => setMounted(true), []);

  // Focus the field, or Cancel for risky actions, and give focus back afterwards.
  useEffect(() => {
    if (!mounted) return;
    const before = document.activeElement as HTMLElement | null;
    const target = isPrompt ? inputRef.current : danger ? cancelRef.current : confirmRef.current;
    target?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      before?.focus?.();
    };
  }, [mounted, isPrompt, danger]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
      return;
    }
    if (e.key === "Tab") {
      // Keep keyboard focus inside the dialog.
      const items = panelRef.current?.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input, textarea",
      );
      if (!items || items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  if (!mounted) return null;

  const multiline = isPrompt && p.multiline !== false;
  const heading = opts.title ?? opts.message ?? "";
  const body = opts.title ? opts.message : undefined;

  return createPortal(
    <div
      className="dialog-root fixed inset-0 z-[120] flex items-end justify-center p-3 sm:items-center sm:p-6"
      onKeyDown={onKeyDown}
    >
      <div className="dialog-backdrop absolute inset-0 bg-[rgba(12,36,33,0.5)] backdrop-blur-[2px]" onClick={cancel} />
      <div
        ref={panelRef}
        role={danger ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={body ? bodyId : undefined}
        className="dialog-panel relative w-full max-w-[420px] rounded-2xl border border-[var(--line)] bg-[var(--cream)] p-5 shadow-[0_24px_60px_rgba(12,36,33,0.3)] sm:p-6"
      >
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
              danger
                ? "bg-[color-mix(in_srgb,var(--sale)_12%,transparent)] text-[var(--sale)]"
                : "bg-[color-mix(in_srgb,var(--gold)_16%,transparent)] text-[var(--gold)]"
            }`}
          >
            {danger ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M12 8v5M12 16.5v.5" strokeLinecap="round" />
                <path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinejoin="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 7.5v.5" strokeLinecap="round" />
              </svg>
            )}
          </span>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id={titleId} className="text-[1.02rem] font-semibold leading-snug text-[var(--ink)]">
              {heading}
            </h2>
            {body ? (
              <p id={bodyId} className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">
                {body}
              </p>
            ) : null}
          </div>
        </div>

        {isPrompt ? (
          <div className="mt-4">
            {p.label ? (
              <label htmlFor={fieldId} className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                {p.label}
              </label>
            ) : null}
            {multiline ? (
              <textarea
                id={fieldId}
                ref={inputRef}
                rows={3}
                value={value}
                placeholder={p.placeholder}
                aria-label={p.label ? undefined : heading}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) accept();
                }}
                className="w-full resize-y rounded-xl border border-[var(--line)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--teal)]"
              />
            ) : (
              <input
                id={fieldId}
                ref={inputRef}
                value={value}
                placeholder={p.placeholder}
                aria-label={p.label ? undefined : heading}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    accept();
                  }
                }}
                className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--teal)]"
              />
            )}
            {minLength > 0 ? (
              <p className="mt-1.5 text-xs text-[var(--muted)]">
                {minLength > 1 ? t("minChars", { count: minLength }) : t("required")}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={cancel}
            className="h-11 rounded-xl border border-[var(--line)] bg-white px-5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--ink)]"
          >
            {opts.cancelLabel ?? t("cancel")}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={accept}
            disabled={tooShort}
            className={`h-11 rounded-xl px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45 ${
              danger ? "bg-[var(--sale)] hover:brightness-95" : "bg-[var(--ink)] hover:bg-[var(--teal)]"
            }`}
          >
            {opts.confirmLabel ?? t("confirm")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
