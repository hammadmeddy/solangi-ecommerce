import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { refreshSessionCookie } from "@/lib/session";
import { logActivity } from "@/lib/activity";
import { accountId } from "@/lib/customer";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

// Mobile number and email are what you sign in with, so they change only under
// Settings & security (password needed, and the new email is confirmed by code).
const bodySchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  city: z.string().trim().max(60).optional(),
  occupation: z.string().trim().max(80).optional(),
  gender: z.enum(["", "male", "female", "other"]).optional(),
  birthDate: z
    .string()
    .refine((v) => {
      if (v === "") return true;
      const d = new Date(`${v}T00:00:00Z`);
      // The round trip refuses days that don't exist, such as 30 February.
      return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= "1900-01-01" && v < today();
    }, "Check your date of birth")
    .optional(),
  cnic: z
    .string()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .refine((v) => v === "" || /^\d{13}$/.test(v), "A CNIC has 13 digits, like 12345-1234567-1")
    .transform((v) => (v ? `${v.slice(0, 5)}-${v.slice(5, 12)}-${v.slice(12)}` : ""))
    .optional(),
});

export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const u = await prisma.user.findUniqueOrThrow({
    where: { id: session.sub },
    select: { id: true, occupation: true, gender: true, birthDate: true, cnic: true, avatar: { select: { updatedAt: true } } },
  });
  return jsonOk({
    profile: {
      accountId: accountId(u.id),
      occupation: u.occupation ?? "",
      gender: u.gender ?? "",
      birthDate: u.birthDate ?? "",
      cnic: u.cnic ?? "",
      avatarAt: u.avatar?.updatedAt.getTime(),
    },
  });
}

export async function PATCH(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check your details", 400);
  const { name, ...rest } = parsed.data;

  const user = await prisma.user.update({
    where: { id: session.sub },
    // Only what was sent changes; an empty field is cleared.
    data: { name, ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v || null])) },
  });

  // Keep the cookie's display name in step.
  await refreshSessionCookie({ ...session, name: user.name });
  await logActivity(user.id, "profile", "", req);

  return jsonOk({
    user: {
      id: user.id,
      name: user.name,
      phone: user.phone,
      email: user.email ?? undefined,
      city: user.city ?? undefined,
      role: user.role,
    },
  });
}
