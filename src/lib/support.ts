import type { Order, SupportTicket, TicketMessage, User } from "@prisma/client";
import { prisma } from "@/lib/db";

export const TICKET_CATEGORIES = ["order", "payment", "product", "account", "complaint", "withdrawal", "verification", "marketing", "technical", "other"] as const;
export const TICKET_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const TICKET_STATUSES = ["open", "in_progress", "answered", "resolved", "closed"] as const;

type TicketRow = SupportTicket & {
  order?: Pick<Order, "publicId"> | null;
  user?: Pick<User, "name" | "phone" | "email" | "role">;
  messages?: (TicketMessage & { author?: Pick<User, "name"> })[];
  _count?: { messages: number };
};

export function toClientTicket(t: TicketRow) {
  return {
    id: t.publicId,
    subject: t.subject,
    category: t.category,
    status: t.status,
    priority: t.priority,
    assigneeId: t.assigneeId,
    firstReplyAt: t.firstReplyAt?.toISOString() ?? null,
    resolvedAt: t.resolvedAt?.toISOString() ?? null,
    order: t.order?.publicId ?? null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    customer: t.user ? { name: t.user.name, phone: t.user.phone, email: t.user.email, role: t.user.role } : null,
    messageCount: t._count?.messages ?? t.messages?.length ?? 0,
    messages:
      t.messages?.map((m) => ({
        id: m.id,
        fromStaff: m.fromStaff,
        author: m.fromStaff ? "Solangi support" : (m.author?.name ?? ""),
        body: m.body,
        attachmentUrl: m.attachmentUrl,
        createdAt: m.createdAt.toISOString(),
      })) ?? null,
  };
}

export type ClientTicket = ReturnType<typeof toClientTicket>;

export const TICKET_INCLUDE = {
  order: { select: { publicId: true } },
  user: { select: { name: true, phone: true, email: true, role: true } },
  messages: {
    include: { author: { select: { name: true } } },
    orderBy: { createdAt: "asc" as const },
  },
};

/** The ticket with its messages, for its owner or an admin. */
export async function loadTicket(publicId: string, userId: string, isAdmin: boolean) {
  const ticket = await prisma.supportTicket.findUnique({ where: { publicId }, include: TICKET_INCLUDE });
  if (!ticket || (!isAdmin && ticket.userId !== userId)) return null;
  return ticket;
}

