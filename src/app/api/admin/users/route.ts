import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { deliver } from "@/lib/decision-mail";
import { logActivity } from "@/lib/activity";
import { normalizePhone } from "@/lib/phone";

export async function GET(req: Request) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;

  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  const role = url.searchParams.get("role") ?? "";
  const status = url.searchParams.get("status") ?? "";

  // The account ID a customer reads out, e.g. SC-7K2QX9AB
  const code = /^SC-?([a-z0-9]{8})$/i.exec(q)?.[1].toLowerCase();

  const users = await prisma.user.findMany({
    where: {
      ...(["customer", "seller", "admin"].includes(role) ? { role } : {}),
      ...(["active", "suspended"].includes(status) ? { status } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q } },
              { phone: { contains: q } },
              { email: { contains: q } },
              ...(code ? [{ id: { endsWith: code } }] : []),
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      role: true,
      status: true,
      city: true,
      createdAt: true,
      store: { select: { id: true, name: true, status: true } },
      _count: { select: { orders: true } },
    },
  });

  return jsonOk({
    users: users.map(({ _count, createdAt, ...user }) => ({
      ...user,
      orderCount: _count.orders,
      createdAt: createdAt.toISOString(),
    })),
  });
}

const addAdminSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z
    .string()
    .trim()
    .transform(normalizePhone)
    .refine((p) => /^03\d{9}$/.test(p), "Enter a mobile number like 03xxxxxxxxx or +92 3xx xxxxxxx"),
  email: z.string().trim().email().max(120),
});

/**
 * Adds an admin: creates the account, or promotes an existing one with that
 * phone. The new admin sets their own password from the admin sign-in page
 * ("Set or reset password"); a code goes to this email. Nobody else ever
 * knows or chooses their password.
 */
export async function POST(req: Request) {
  const auth = await requireRoles(["admin"]);
  if (auth.error) return auth.error;
  const parsed = addAdminSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the name, phone and email", 400);
  const { name, email } = parsed.data;
  const phone = parsed.data.phone;
  const lower = email.toLowerCase();

  const existing = await prisma.user.findUnique({ where: { phone } });
  if (existing?.status === "deleted") return jsonError("That phone belongs to a deleted account", 409);
  if (existing?.role === "admin") return jsonError("This phone is already an admin", 409);

  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: { role: "admin", status: "active", email: lower, name, sessionVersion: { increment: 1 } },
      })
    : await prisma.user.create({ data: { phone, name, email: lower, role: "admin" } });

  const site = (process.env.SOLANGI_SITE_URL || "https://solangiecommerce.com").replace(/\/+$/, "");
  const email_ = await deliver(
    { name: user.name, email: user.email },
    {
      subject: "You are now a Solangi admin",
      heading: "Your Solangi admin access",
      lines: [
        `${auth.session.name} added you as an admin of Solangi Ecommerce.`,
        `To start, open the admin sign-in page, click "Set or reset password" and enter your phone ${user.phone}. A code will come to this email.`,
      ],
      cta: { label: "Set your password", path: "/en/auth/admin/reset" },
    },
  );
  await logActivity(auth.session.sub, "settings", `added admin ${user.phone}`, req);
  return jsonOk({
    user: { id: user.id, name: user.name, phone: user.phone, email: user.email, role: user.role },
    email: email_,
    setupUrl: `${site}/en/auth/admin/reset`,
  });
}
