import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { decodeImageDataUrl } from "@/lib/uploads";

/** The signed-in person's own picture; admins can open anyone's with ?user=. */
export async function GET(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const userId = new URL(req.url).searchParams.get("user") ?? session.sub;
  if (userId !== session.sub && session.role !== "admin") return jsonError("No picture", 404);
  const row = await prisma.userAvatar.findUnique({ where: { userId } });
  if (!row) return jsonError("No picture", 404);
  return new Response(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.mime,
      // The address carries a version, so a new picture gets a new address.
      "Cache-Control": "private, max-age=86400",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function PUT(req: Request) {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  const parsed = z.object({ imageDataUrl: z.string().max(2_200_000) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose a smaller picture", 400);
  let image: ReturnType<typeof decodeImageDataUrl>;
  try {
    image = decodeImageDataUrl(parsed.data.imageDataUrl);
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Choose another picture", 400);
  }
  const data = { mime: image.ext === "jpg" ? "image/jpeg" : `image/${image.ext}`, data: image.buffer };
  const row = await prisma.userAvatar.upsert({
    where: { userId: session.sub },
    create: { userId: session.sub, ...data },
    update: data,
    select: { updatedAt: true },
  });
  return jsonOk({ avatarAt: row.updatedAt.getTime() });
}

export async function DELETE() {
  const session = await getActiveSession();
  if (!session) return jsonError("Sign in required", 401);
  await prisma.userAvatar.deleteMany({ where: { userId: session.sub } });
  return jsonOk({ ok: true });
}
