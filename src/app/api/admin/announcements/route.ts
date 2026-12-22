import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { deliver } from "@/lib/decision-mail";
import { notify } from "@/lib/notify";

const CUSTOMERS = { role: "customer", status: "active" };

export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const [rows, stores, customers, byEmail] = await Promise.all([
    prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.sellerStore.findMany({ where: { status: "approved" }, select: { userId: true, name: true }, orderBy: { name: "asc" } }),
    prisma.user.count({ where: CUSTOMERS }),
    prisma.user.count({ where: { ...CUSTOMERS, emailOffers: true, email: { not: null } } }),
  ]);
  const name = new Map(stores.map((s) => [s.userId, s.name]));
  return jsonOk({
    sellers: stores,
    customers,
    byEmail,
    announcements: rows.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      audience: a.audience,
      store: a.sellerId ? (name.get(a.sellerId) ?? "?") : null,
      recipients: a.recipients,
      createdAt: a.createdAt.toISOString(),
    })),
  });
}

const schema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(5).max(1500),
  audience: z.enum(["sellers", "customers"]).default("sellers"),
  sellerId: z.string().nullable().default(null),
  /** The page an offer opens */
  link: z.enum(["/", "/account/coupons", "/account/rewards"]).default("/"),
});

/** Sends a message to one or all approved sellers, or an offer to every customer. */
export async function POST(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Write a title and a message", 400);
  const { title, body, audience, sellerId, link } = parsed.data;

  if (audience === "customers") {
    const people = await prisma.user.findMany({ where: CUSTOMERS, select: { id: true, name: true, email: true, emailOffers: true } });
    if (!people.length) return jsonError("There are no customers yet", 404);
    const data = JSON.stringify({ title, body, link });
    await prisma.$transaction([
      prisma.announcement.create({ data: { title, body, audience, link, recipients: people.length } }),
      ...Array.from({ length: Math.ceil(people.length / 500) }, (_, i) =>
        prisma.notification.createMany({ data: people.slice(i * 500, (i + 1) * 500).map((p) => ({ userId: p.id, type: "promotion", data, link })) }),
      ),
    ]);
    const site = await prisma.siteSetting.findUnique({ where: { id: "solo" }, select: { notifyByEmail: true } });
    const mail = site && !site.notifyByEmail ? [] : people.filter((p) => p.emailOffers && p.email);
    // One at a time, after the reply, so the mail server isn't flooded.
    void (async () => {
      for (const p of mail) {
        await deliver(
          { name: p.name, email: p.email },
          {
            subject: title,
            heading: title,
            lines: [...body.split(/\n+/), "You get this because offers by email are on. Turn them off in your account under Settings & security."],
            cta: { label: "Open Solangi", path: `/en${link === "/" ? "" : link}` },
          },
        ).catch((err) => console.error("[offers] email failed", err));
      }
    })();
    return jsonOk({ recipients: people.length, emails: mail.length }, { status: 201 });
  }

  const to = await prisma.sellerStore.findMany({ where: { status: "approved", ...(sellerId ? { userId: sellerId } : {}) }, select: { userId: true } });
  if (!to.length) return jsonError("No approved seller to send this to", 404);
  await prisma.announcement.create({ data: { title, body, sellerId, recipients: to.length } });
  for (let i = 0; i < to.length; i += 10) {
    await Promise.all(to.slice(i, i + 10).map((s) => notify(s.userId, { type: "announcement", title, body })));
  }
  return jsonOk({ recipients: to.length }, { status: 201 });
}
