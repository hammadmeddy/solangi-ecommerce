import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { saveImageUpload } from "@/lib/uploads";

const bodySchema = z.object({ dataUrl: z.string().max(2_200_000) });

/** Uploads one product photo and returns its URL. The seller's id in the name keeps it theirs. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Image must be under 1.5MB", 400);
  try {
    const tail = Math.random().toString(36).slice(2, 7);
    return jsonOk({ url: await saveImageUpload("product", `${gate.session.sub}-${tail}`, parsed.data.dataUrl) });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Image upload failed", 400);
  }
}
