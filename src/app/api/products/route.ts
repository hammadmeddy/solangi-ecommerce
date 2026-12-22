import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { jsonOk, productToDemo } from "@/lib/api-map";
import { modeFor, MODELS } from "@/lib/marketplace";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("mode");
  const categoryId = searchParams.get("category");
  const q = searchParams.get("q")?.trim();
  const sellerOnly = searchParams.get("sellerOnly") === "1";
  // ?ids=a,b — quantity limits for the cart, including items that just sold out.
  const ids = searchParams.get("ids")?.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 100);
  if (ids?.length) {
    const rows = await prisma.product.findMany({ where: { id: { in: ids }, status: { in: ["active", "out"] } }, include: { category: true, offers: true } });
    return jsonOk({ products: rows.map(productToDemo) });
  }

  const where: Prisma.ProductWhereInput = {
    status: "active",
    stock: { gt: 0 },
  };

  if (mode && mode !== "all") {
    // Products listed here through an approved offer in another model count too.
    const viaOffer = MODELS.filter((m) => mode !== "services" && modeFor(m, "product") === mode);
    where.AND = {
      OR: [{ mode }, { mode: { not: "services" }, offers: { some: { model: { in: viaOffer }, status: "active" } } }],
    };
  }
  if (categoryId && categoryId !== "all") {
    where.categoryId = categoryId;
  }
  if (sellerOnly) {
    where.sellerId = { not: null };
  }
  if (q) {
    where.OR = [
      { name: { contains: q } },
      { description: { contains: q } },
      { sellerName: { contains: q } },
      { category: { name: { contains: q } } },
    ];
  }

  const products = await prisma.product.findMany({
    where,
    include: { category: true, offers: true },
    orderBy: [{ mode: "asc" }, { name: "asc" }],
    take: 500,
  });

  return jsonOk({ products: products.map(productToDemo) });
}
