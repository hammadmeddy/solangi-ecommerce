import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";

const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(160),
  locale: z.enum(["en", "ur"]).optional(),
});

/** Footer "Subscribe Now". Same answer whether or not the email was already on the list. */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a valid email address", 400);
  const { email, locale } = parsed.data;
  try {
    await prisma.newsletterSubscriber.upsert({
      where: { email },
      update: { unsubscribedAt: null, ...(locale ? { locale } : {}) },
      create: { email, locale: locale ?? "en" },
    });
    return jsonOk({ ok: true });
  } catch {
    return jsonError("Couldn't subscribe right now. Please try again.", 503);
  }
}
