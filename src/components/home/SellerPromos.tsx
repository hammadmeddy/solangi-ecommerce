import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/db";
import { productToDemo } from "@/lib/api-map";
import { campaignProducts } from "@/lib/campaigns";
import { Link } from "@/i18n/navigation";
import { ProductCard } from "@/components/catalog/ProductCard";

/** Banners and featured products from sellers, once an admin has approved their place here. */
export async function SellerPromos() {
  const to = await getTranslations("Ops");
  const now = new Date();
  const load = async () => {
    const rows = await prisma.sellerCampaign.findMany({
      where: {
        kind: { in: ["featured", "banner"] },
        status: "approved",
        startsAt: { lte: now },
        endsAt: { gt: now },
        seller: { store: { status: "approved" } },
      },
      orderBy: { startsAt: "asc" },
      take: 12,
    });
    const products = await prisma.product.findMany({
      where: { id: { in: rows.flatMap(campaignProducts) }, status: "active" },
      include: { category: { select: { name: true } } },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    const live = (c: (typeof rows)[number]) => campaignProducts(c).flatMap((id) => byId.get(id) ?? []);
    const seen = new Set<string>();
    return {
      banners: rows.filter((c) => c.kind === "banner" && c.bannerUrl && live(c).length).slice(0, 3).map((c) => ({ c, product: live(c)[0] })),
      featured: rows
        .filter((c) => c.kind === "featured")
        .flatMap((c) => live(c).map((product) => ({ c, product })))
        .filter(({ product }) => !seen.has(product.id) && seen.add(product.id))
        .slice(0, 8),
    };
  };
  const { banners, featured } = await load().catch(() => ({ banners: [], featured: [] }));
  if (!banners.length && !featured.length) return null;
  return (
    <section id="seller-promos" className="py-10">
      <div className="wrap grid gap-6">
        {banners.length ? (
          <div className={`grid gap-4 ${banners.length > 1 ? "md:grid-cols-2" : ""}`}>
            {banners.map(({ c, product }) => (
              <Link key={c.id} href={`/product/${product.id}?c=${c.id}`} className="block overflow-hidden rounded-2xl border border-[var(--line)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.bannerUrl!} alt={c.name} className="max-h-72 w-full object-cover" loading="lazy" />
              </Link>
            ))}
          </div>
        ) : null}
        {featured.length ? (
          <div>
            <h2 className="font-display mb-4 text-[clamp(1.8rem,3vw,2.35rem)] font-semibold leading-tight">{to("promosTitle")}</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 md:gap-4">
              {featured.map(({ c, product }) => (
                <ProductCard key={product.id} product={productToDemo(product)} campaignId={c.id} />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
