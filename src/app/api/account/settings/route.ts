import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { logActivity } from "@/lib/activity";

const SELECT = { locale: true, emailOrderUpdates: true, emailOffers: true } as const;

export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const settings = await prisma.user.findUnique({ where: { id: session.sub }, select: SELECT });
  return jsonOk({ settings });
}

const patchSchema = z.object({
  locale: z.enum(["en", "ur"]).optional(),
  emailOrderUpdates: z.boolean().optional(),
  emailOffers: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid settings", 400);
  const settings = await prisma.user.update({
    where: { id: session.sub },
    data: parsed.data,
    select: SELECT,
  });
  await logActivity(session.sub, "settings", Object.keys(parsed.data).join(", "), req);
  return jsonOk({ settings });
}
