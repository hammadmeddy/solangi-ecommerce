import type { Prisma, SellerStore } from "@prisma/client";
import { prisma } from "@/lib/db";

/** On vacation now: switched on, and the return date (if any) hasn't passed. */
export function isAway(s: Pick<SellerStore, "vacation" | "vacationUntil">, now = new Date()) {
  return s.vacation && (!s.vacationUntil || s.vacationUntil > now);
}

/** Which of these sellers have paused orders. Orders placed before carry on as normal. */
export async function awaySellers(ids: (string | null)[], tx: Prisma.TransactionClient = prisma) {
  const userIds = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (!userIds.length) return new Set<string>();
  const stores = await tx.sellerStore.findMany({
    where: { userId: { in: userIds }, vacation: true },
    select: { userId: true, vacation: true, vacationUntil: true },
  });
  return new Set(stores.filter((s) => isAway(s)).map((s) => s.userId));
}
