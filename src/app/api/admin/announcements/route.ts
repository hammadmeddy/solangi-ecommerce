import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { notify } from "@/lib/notify";

export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const [rows, stores] = await Promise.all([
    prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.sellerStore.findMany({ where: { status: "approved" }, select: { userId: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const name = new Map(stores.map((s) => [s.userId, s.name]));
  return jsonOk({
    sellers: stores,
    announcements: rows.map((a) => ({ id: a.id, title: a.title, body: a.body, store: a.sellerId ? (name.get(a.sellerId) ?? "?") : null, recipients: a.recipients, createdAt: a.createdAt.toISOString() })),
  });
}

const schema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(5).max(1500),
  sellerId: z.string().nullable().default(null),
});

/** Sends a message to one approved seller, or to all of them. */
export async function POST(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Write a title and a message", 400);
  const { title, body, sellerId } = parsed.data;
  const to = await prisma.sellerStore.findMany({ where: { status: "approved", ...(sellerId ? { userId: sellerId } : {}) }, select: { userId: true } });
  if (!to.length) return jsonError("No approved seller to send this to", 404);
  await prisma.announcement.create({ data: { title, body, sellerId, recipients: to.length } });
  for (let i = 0; i < to.length; i += 10) {
    await Promise.all(to.slice(i, i + 10).map((s) => notify(s.userId, { type: "announcement", title, body })));
  }
  return jsonOk({ recipients: to.length }, { status: 201 });
}
