import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";

function csvCell(v: string) {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export async function GET(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const rows = await prisma.newsletterSubscriber.findMany({ orderBy: { createdAt: "desc" } });
  if (url.searchParams.get("format") === "csv") {
    const lines = ["email,language,subscribed_at,status"];
    for (const r of rows) {
      lines.push(
        [r.email, r.locale, r.createdAt.toISOString(), r.unsubscribedAt ? "removed" : "subscribed"].map(csvCell).join(","),
      );
    }
    return new Response(lines.join("\r\n") + "\r\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="solangi-newsletter-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }
  return jsonOk({
    subscribers: rows.map((r) => ({
      id: r.id,
      email: r.email,
      locale: r.locale,
      createdAt: r.createdAt.toISOString(),
      unsubscribedAt: r.unsubscribedAt?.toISOString() ?? null,
    })),
  });
}

const patch = z.object({ id: z.string().min(1).max(40), subscribed: z.boolean() });

/** Remove someone from the list (or put them back). */
export async function PATCH(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid request", 400);
  const row = await prisma.newsletterSubscriber
    .update({
      where: { id: parsed.data.id },
      data: { unsubscribedAt: parsed.data.subscribed ? null : new Date() },
    })
    .catch(() => null);
  if (!row) return jsonError("Subscriber not found", 404);
  return jsonOk({ ok: true });
}
