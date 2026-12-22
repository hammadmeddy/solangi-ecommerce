"use client";

import { FormEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { apiPost, apiSend } from "@/lib/api-client";
import { readDataUrl } from "@/lib/read-file";
import { useToast } from "@/components/ui/Toaster";
import { ghostBtn, inputClass, primaryBtn, StatusPill } from "@/components/admin/AdminBits";
import type { ClientTicket } from "@/lib/support";

/** One support request with its messages, a reply box and close/reopen. Used by customers and admins. */
export function TicketThread({
  ticket,
  staff,
  admins,
  onChange,
}: {
  ticket: ClientTicket;
  /** Admin view: replies are labelled as staff and the customer is shown */
  staff?: boolean;
  /** Admins the request can be given to */
  admins?: { id: string; name: string }[];
  onChange: (ticket: ClientTicket) => void;
}) {
  const t = useTranslations("Support");
  const toast = useToast();
  const [reply, setReply] = useState("");
  const [image, setImage] = useState("");
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (reply.trim().length < 2) return;
    setBusy(true);
    try {
      const res = await apiPost<{ ticket: ClientTicket }>(`/api/support/${ticket.id}/messages`, {
        body: reply.trim(),
        ...(image ? { imageDataUrl: image } : {}),
      });
      setReply("");
      setImage("");
      setFileKey((k) => k + 1);
      onChange(res.ticket);
      toast.success(staff ? t("replySentStaff") : t("replySent"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: "open" | "closed") {
    await change({ status });
  }

  async function change(body: { status?: string; priority?: string; assigneeId?: string | null }) {
    setBusy(true);
    try {
      const res = await apiSend<{ ticket: ClientTicket }>("PATCH", `/api/support/${ticket.id}`, body);
      onChange(res.ticket);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
        <StatusPill status={ticket.status} label={t(`status.${ticket.status}`)} />
        <span>
          {ticket.id} · {t(`category.${ticket.category}`)}
          {ticket.order ? ` · ${t("aboutOrder", { order: ticket.order })}` : ""}
        </span>
        {staff && ticket.customer ? (
          <span>
            · {ticket.customer.name} · {ticket.customer.phone}
            {ticket.customer.email ? ` · ${ticket.customer.email}` : ""}
          </span>
        ) : null}
      </div>

      {staff ? (
        <div className="flex flex-wrap gap-2 text-xs font-medium">
          <select aria-label={t("statusLabel")} disabled={busy} value={ticket.status} onChange={(e) => void change({ status: e.target.value })} className={inputClass}>
            {["open", "in_progress", "answered", "resolved", "closed"].map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}`)}
              </option>
            ))}
          </select>
          <select aria-label={t("priorityLabel")} disabled={busy} value={ticket.priority} onChange={(e) => void change({ priority: e.target.value })} className={inputClass}>
            {["low", "medium", "high", "urgent"].map((p) => (
              <option key={p} value={p}>
                {t(`priority.${p}`)}
              </option>
            ))}
          </select>
          <select aria-label={t("assignee")} disabled={busy} value={ticket.assigneeId ?? ""} onChange={(e) => void change({ assigneeId: e.target.value || null })} className={inputClass}>
            <option value="">{t("nobody")}</option>
            {admins?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <ol className="grid gap-2">
        {ticket.messages?.map((m) => (
          <li
            key={m.id}
            className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${
              m.fromStaff
                ? "justify-self-start border border-[var(--line)] bg-[var(--teal-soft)]"
                : "justify-self-end border border-[var(--line)] bg-white"
            }`}
          >
            <p className="mb-0.5 text-[0.7rem] font-semibold text-[var(--muted)]">
              {m.fromStaff ? t("staffName") : m.author} · {new Date(m.createdAt).toLocaleString()}
            </p>
            <p className="whitespace-pre-wrap">{m.body}</p>
            {m.attachmentUrl ? (
              <a href={m.attachmentUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-[var(--teal)] hover:underline">
                {t("openPicture")}
              </a>
            ) : null}
          </li>
        ))}
      </ol>

      {ticket.status === "closed" ? (
        <p className="text-sm text-[var(--muted)]">
          {t("closedNote")}{" "}
          <button type="button" disabled={busy} className="font-semibold text-[var(--teal)] hover:underline" onClick={() => void setStatus("open")}>
            {t("reopen")}
          </button>
        </p>
      ) : (
        <form onSubmit={send} className="grid gap-2">
          <textarea
            rows={3}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder={staff ? t("replyPlaceholderStaff") : t("replyPlaceholder")}
            className={inputClass}
          />
          <PictureInput key={fileKey} onPick={setImage} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || reply.trim().length < 2} className={primaryBtn}>
              {t("send")}
            </button>
            <button type="button" disabled={busy} className={ghostBtn} onClick={() => void setStatus("closed")}>
              {t("close")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** An optional picture for a support message. */
export function PictureInput({ onPick }: { onPick: (dataUrl: string) => void }) {
  const t = useTranslations("Support");
  const toast = useToast();
  return (
    <label className="grid gap-1 text-xs font-medium">
      {t("addPicture")}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="text-xs"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file && file.size > 1_400_000) {
            e.target.value = "";
            toast.error(t("pictureTooBig"));
            return onPick("");
          }
          onPick(file ? await readDataUrl(file) : "");
        }}
      />
    </label>
  );
}
