import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { IMPORT_COLUMNS, IMPORT_MAX_ROWS, parseCsv } from "@/lib/csv";
import { listingSchema } from "@/lib/listing-schema";
import { ListingError, saveListing } from "@/lib/listing-save";

const bodySchema = z.object({
  csv: z.string().min(1).max(500_000),
  /** true = only check the file */
  check: z.boolean().default(true),
  /** true = save the rows as drafts instead of sending them for review */
  draft: z.boolean().default(false),
});

export type ImportRow = { row: number; name: string; ok: boolean; error?: string };

const FIELD_LABEL: Record<string, string> = {
  model: "model must be c2c, b2c, b2b or d2c",
  name: "name is missing or longer than 120 letters",
  pricePkr: "price must be a whole number above 0",
  stock: "stock must be a whole number, 0 or more",
  salePricePkr: "sale_price must be a whole number above 0, or empty",
  minQty: "min_qty must be a whole number above 0, or empty",
  maxQty: "max_qty must be a whole number above 0, or empty",
  condition: "condition must be new, used or refurbished, or empty",
};

/** Bulk upload: every row goes through the same rules and review as the listing form. */
export async function POST(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose a CSV file under 500 KB", 400);

  const rows = parseCsv(parsed.data.csv);
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const missing = ["model", "name", "category", "price", "stock"].filter((c) => !head.includes(c));
  if (missing.length) return jsonError(`Missing column: ${missing.join(", ")}. Use the template.`, 400);
  const body = rows
    .map((cells, i) => ({ cells, row: i + 1 }))
    .slice(1)
    .filter((r) => r.cells.some((c) => c.trim()));
  if (!body.length) return jsonError("The file has no products", 400);
  if (body.length > IMPORT_MAX_ROWS) return jsonError(`Upload at most ${IMPORT_MAX_ROWS} products at a time`, 400);

  const categories = await prisma.category.findMany({ select: { id: true, name: true } });
  const catOf = new Map(categories.flatMap((c) => [[c.id.toLowerCase(), c.id], [c.name.toLowerCase(), c.id]]));
  const seller = { id: gate.session.sub, name: gate.session.name };
  const skus = new Set<string>();
  const results: ImportRow[] = [];

  for (const { cells, row } of body) {
    const get = (c: (typeof IMPORT_COLUMNS)[number]) => (cells[head.indexOf(c)] ?? "").trim();
    // "1,500" is fine; anything that isn't a number becomes NaN and fails the check.
    const num = (c: (typeof IMPORT_COLUMNS)[number]) => {
      const v = get(c).replace(/,/g, "");
      return v === "" ? null : Number(v);
    };
    const name = get("name");
    const fail = (error: string) => results.push({ row, name, ok: false, error });
    const categoryId = catOf.get(get("category").toLowerCase());
    if (!categoryId) {
      fail(`Unknown category "${get("category").slice(0, 40)}"`);
      continue;
    }
    const sku = get("sku");
    if (sku && skus.has(sku)) {
      fail(`SKU ${sku.slice(0, 60)} is in this file twice`);
      continue;
    }
    const input = listingSchema.safeParse({
      model: get("model").toLowerCase(),
      kind: "product",
      name,
      categoryId,
      pricePkr: num("price"),
      stock: num("stock"),
      description: get("description"),
      sku,
      condition: get("condition").toLowerCase() || null,
      salePricePkr: num("sale_price"),
      minQty: num("min_qty"),
      maxQty: num("max_qty"),
      details: { brand: get("brand") },
      draft: parsed.data.draft,
    });
    if (!input.success) {
      const field = String(input.error.issues[0]?.path[0] ?? "");
      fail(FIELD_LABEL[field] ?? `Check ${field || "this row"}`);
      continue;
    }
    try {
      await saveListing(seller, input.data, null, parsed.data.check);
      if (sku) skus.add(sku);
      results.push({ row, name, ok: true });
    } catch (err) {
      if (!(err instanceof ListingError)) throw err;
      fail(err.message);
    }
  }
  return jsonOk({ checked: parsed.data.check, results });
}
