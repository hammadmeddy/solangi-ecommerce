import { readFile, stat } from "node:fs/promises";
import path from "node:path";

/**
 * Serves images uploaded while the site is running (products, categories, hero, returns, team).
 * Next.js only serves files that were in `public/` at build time, so without this route every
 * upload made after a deploy returns 404.
 */
const ROOT = path.resolve(process.cwd(), "public", "uploads");
const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path ?? [];
  if (parts.some((p) => !p || p === "." || p === ".." || p.includes("\\") || p.includes("\0"))) {
    return new Response("Not found", { status: 404 });
  }
  const abs = path.resolve(ROOT, ...parts);
  const type = TYPES[path.extname(abs).toLowerCase()];
  if (!type || !abs.startsWith(ROOT + path.sep)) return new Response("Not found", { status: 404 });
  try {
    const info = await stat(abs);
    if (!info.isFile()) return new Response("Not found", { status: 404 });
    const body = await readFile(abs);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": type,
        "Content-Length": String(body.length),
        // File names include a timestamp, so a changed image always gets a new URL.
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
