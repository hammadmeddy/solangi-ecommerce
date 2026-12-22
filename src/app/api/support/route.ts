import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, toClientTicket } from "@/lib/support";
import { saveImageUpload } from "@/lib/uploads";
import { logActivity } from "@/lib/activity";

export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const rows = await prisma.supportTicket.findMany({
    where: { userId: session.sub },
    include: { order: { select: { publicId: true } }, _count: { select: { messages: true } } },
    orderBy: { updatedAt: "desc" },
  });
  return jsonOk({ tickets: rows.map(toClientTicket) });
}

const createSchema = z.object({
  subject: z.string().trim().min(4).max(120),
  category: z.enum(TICKET_CATEGORIES),
  order: z.string().max(40).optional(),
  body: z.string().trim().min(10).max(2000),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  /** A screenshot or photo */
  imageDataUrl: z.string().max(2_200_000).optional(),
});

/** Opens a support request or complaint, optionally about one of the customer's orders. */
export async function POST(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Add a subject and describe the issue (at least 10 characters)", 400);

  let orderId: string | null = null;
  if (parsed.data.order) {
    const order = await prisma.order.findFirst({
      where: { publicId: parsed.data.order, OR: [{ userId: session.sub }, { items: { some: { sellerId: session.sub } } }] },
      select: { id: true },
    });
    if (!order) return jsonError("Order not found", 404);
    orderId = order.id;
  }

  let publicId = "";
  for (let attempt = 0; attempt < 5 && !publicId; attempt++) {
    const candidate = `T-${100000 + Math.floor(Math.random() * 900000)}`;
    if (!(await prisma.supportTicket.findUnique({ where: { publicId: candidate } }))) publicId = candidate;
  }
  if (!publicId) return jsonError("Could not open the request, try again", 500);

  let attachmentUrl: string | null = null;
  if (parsed.data.imageDataUrl) {
    try {
      attachmentUrl = await saveImageUpload("support", `${publicId}-${crypto.randomUUID().slice(0, 8)}`, parsed.data.imageDataUrl);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : "Could not save the picture", 400);
    }
  }

  const ticket = await prisma.supportTicket.create({
    data: {
      publicId,
      userId: session.sub,
      orderId,
      category: parsed.data.category,
      subject: parsed.data.subject,
      messages: { create: { authorId: session.sub, body: parsed.data.body, attachmentUrl } },
      priority: parsed.data.priority ?? "medium",
    },
    include: { order: { select: { publicId: true } }, messages: { include: { author: { select: { name: true } } } } },
  });
  await logActivity(session.sub, "ticket_opened", publicId, req);
  return jsonOk({ ticket: toClientTicket(ticket) });
}
