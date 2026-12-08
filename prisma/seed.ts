import { PrismaClient } from "@prisma/client";
import { CATEGORIES } from "../src/lib/categories";
import { CATALOG } from "../src/lib/products";
import { MODE_CATALOG } from "../src/lib/modes-catalog";
import { CATEGORY_PHOTOS } from "../src/lib/category-images";

const prisma = new PrismaClient();

async function main() {
  for (const [index, cat] of CATEGORIES.entries()) {
    const imageUrl = CATEGORY_PHOTOS[cat.id] ?? null;
    await prisma.category.upsert({
      where: { id: cat.id },
      update: {
        name: cat.name,
        photoLabel: cat.photoLabel,
        hrefKind: cat.href === "services-mode" ? "services-mode" : "category",
        sortOrder: index,
        ...(imageUrl ? { imageUrl } : {}),
      },
      create: {
        id: cat.id,
        name: cat.name,
        photoLabel: cat.photoLabel,
        hrefKind: cat.href === "services-mode" ? "services-mode" : "category",
        sortOrder: index,
        imageUrl,
      },
    });
  }

  const all = [...CATALOG, ...MODE_CATALOG];
  for (const p of all) {
    const imageUrl = p.imageUrl || CATEGORY_PHOTOS[p.categoryId] || null;
    await prisma.product.upsert({
      where: { id: p.id },
      update: {
        name: p.name,
        categoryId: p.categoryId,
        pricePkr: p.pricePkr,
        oldPricePkr: p.oldPricePkr ?? null,
        discountLabel: p.discountLabel ?? null,
        rating: p.rating,
        description: p.description,
        sellerName: p.seller,
        stockLabel: p.stockLabel,
        mode: p.mode ?? "retail",
        minQty: p.minQty ?? null,
        condition: p.condition ?? null,
        serviceArea: p.serviceArea ?? null,
        status: "active",
        ...(imageUrl ? { imageUrl } : {}),
      },
      create: {
        id: p.id,
        name: p.name,
        categoryId: p.categoryId,
        pricePkr: p.pricePkr,
        oldPricePkr: p.oldPricePkr ?? null,
        discountLabel: p.discountLabel ?? null,
        rating: p.rating,
        description: p.description,
        sellerName: p.seller,
        stockLabel: p.stockLabel,
        mode: p.mode ?? "retail",
        minQty: p.minQty ?? null,
        condition: p.condition ?? null,
        serviceArea: p.serviceArea ?? null,
        status: "active",
        stock: p.minQty && p.minQty > 1 ? p.minQty * 20 : 25,
        imageUrl,
      },
    });
  }

  await prisma.user.upsert({
    where: { phone: "03000000000" },
    update: { name: "Solangi Admin", role: "admin" },
    create: {
      phone: "03000000000",
      name: "Solangi Admin",
      role: "admin",
      email: "yasirhammad21@gmail.com",
    },
  });

  await prisma.user.upsert({
    where: { phone: "03001112233" },
    update: { name: "Demo Seller", role: "seller" },
    create: {
      phone: "03001112233",
      name: "Demo Seller",
      role: "seller",
    },
  });

  const seller = await prisma.user.findUniqueOrThrow({ where: { phone: "03001112233" } });
  await prisma.sellerStore.upsert({
    where: { userId: seller.id },
    update: {
      name: "Solangi Demo Store",
      city: "Karachi",
      phone: seller.phone,
      bio: "Seed seller store for backend demos.",
      verified: true,
      status: "approved",
    },
    create: {
      userId: seller.id,
      name: "Solangi Demo Store",
      slug: "solangi-demo-store",
      city: "Karachi",
      phone: seller.phone,
      bio: "Seed seller store for backend demos.",
      verified: true,
      status: "approved",
      reviewedAt: new Date(),
    },
  });

  // Stores created before seller approval existed belong to users who are
  // already sellers: approve them so their panel keeps working. Pending
  // applicants are still customers, so they are not touched.
  const legacy = await prisma.sellerStore.updateMany({
    where: { status: "pending", user: { role: "seller" } },
    data: { status: "approved", reviewedAt: new Date() },
  });
  if (legacy.count) console.log(`Approved ${legacy.count} existing seller store(s).`);

  // Older order lines have no seller; fill it in from the product.
  const unlinked = await prisma.orderItem.findMany({
    where: { sellerId: null, productId: { not: null }, product: { sellerId: { not: null } } },
    select: { id: true, product: { select: { sellerId: true } } },
  });
  for (const line of unlinked) {
    await prisma.orderItem.update({
      where: { id: line.id },
      data: { sellerId: line.product?.sellerId ?? null },
    });
  }

  await prisma.siteSetting.upsert({
    where: { id: "solo" },
    update: {},
    create: { id: "solo", announcement: "" },
  });

  const seedReviews = [
    {
      id: "rev-ayesha",
      quote:
        "Clean shopping experience. I found home goods quickly and checkout felt familiar.",
      author: "Ayesha K.",
      meta: "Karachi · Retail shopper",
      sortOrder: 1,
    },
    {
      id: "rev-usman",
      quote:
        "As a seller I want listings that update prices easily — this layout already makes that feel possible.",
      author: "Usman R.",
      meta: "Lahore · Prospective seller",
      sortOrder: 2,
    },
    {
      id: "rev-sara",
      quote:
        "Language and currency switches in the header are exactly what multi-city families need.",
      author: "Sara M.",
      meta: "Islamabad · Retail shopper",
      sortOrder: 3,
    },
  ];

  for (const rev of seedReviews) {
    await prisma.review.upsert({
      where: { id: rev.id },
      update: {
        quote: rev.quote,
        author: rev.author,
        meta: rev.meta,
        status: "approved",
        sortOrder: rev.sortOrder,
      },
      create: {
        id: rev.id,
        quote: rev.quote,
        author: rev.author,
        meta: rev.meta,
        rating: 5,
        status: "approved",
        locale: "en",
        sortOrder: rev.sortOrder,
      },
    });
  }

  const demoListings = [
    {
      id: "listing-kurta",
      name: "Linen blend kurta set",
      categoryId: "fashion",
      pricePkr: 4290,
      stock: 18,
      status: "active",
      description: "Seller-managed retail listing (demo).",
    },
    {
      id: "listing-dinner",
      name: "Ceramic dinner set · 16 pcs",
      categoryId: "home",
      pricePkr: 7890,
      stock: 6,
      status: "active",
      description: "Seller-managed retail listing (demo).",
    },
    {
      id: "listing-draft",
      name: "New seasonal scarf (draft)",
      categoryId: "fashion",
      pricePkr: 1290,
      stock: 0,
      status: "draft",
      description: "Draft listing — not visible in shop yet.",
    },
  ];

  for (const item of demoListings) {
    const data = {
      name: item.name,
      categoryId: item.categoryId,
      pricePkr: item.pricePkr,
      description: item.description,
      sellerName: "Solangi Demo Store",
      stock: item.stock,
      stockLabel: item.stock > 0 ? "In stock" : "Out of stock",
      status: item.status,
      mode: "retail",
      sellerId: seller.id,
    };
    await prisma.product.upsert({
      where: { id: item.id },
      update: data,
      create: { id: item.id, ...data },
    });
  }

  // IMDAD FIVE levels as confirmed by the client (Dec 2026). A level is
  // created if missing, and an old placeholder level ("IMDAD Level N" with
  // its original numbers) is replaced; anything an admin edited is kept.
  const ranks = [
    { level: 1, name: "INNOVA", coinsRequired: 10000, rewardPkr: 5000 },
    { level: 2, name: "MAGNORA", coinsRequired: 30000, rewardPkr: 15000 },
    { level: 3, name: "DOMINEX", coinsRequired: 60000, rewardPkr: 30000 },
    { level: 4, name: "AURELIX", coinsRequired: 90000, rewardPkr: 45000 },
    { level: 5, name: "DIAMORA", coinsRequired: 135000, rewardPkr: 67500 },
  ];
  const placeholders: Record<number, { coinsRequired: number; rewardPkr: number }> = {
    1: { coinsRequired: 100, rewardPkr: 100 },
    2: { coinsRequired: 500, rewardPkr: 300 },
    3: { coinsRequired: 1500, rewardPkr: 1000 },
    4: { coinsRequired: 5000, rewardPkr: 3000 },
    5: { coinsRequired: 15000, rewardPkr: 10000 },
  };
  for (const r of ranks) {
    const existing = await prisma.rankLevel.findUnique({ where: { level: r.level } });
    const old = placeholders[r.level];
    if (!existing) {
      await prisma.rankLevel.create({ data: { ...r, nameUr: "" } });
    } else if (
      existing.name === `IMDAD Level ${r.level}` &&
      existing.coinsRequired === old.coinsRequired &&
      existing.rewardPkr === old.rewardPkr
    ) {
      await prisma.rankLevel.update({ where: { level: r.level }, data: { ...r, nameUr: "" } });
    }
  }

  // Solangi's commission per category (client list, Dec 2026), mapped to the
  // site's categories. Set only where no rate is stored yet. Agriculture,
  // Industrial, Construction and Services wait for the client and use the
  // site default meanwhile.
  const categoryCommission: Record<string, number> = {
    computers: 12, // Computers & Laptops
    fashion: 30, // Fashion & Clothing
    shoes: 25, // Shoes & Footwear / Bags & Luggage
    home: 25, // Home & Kitchen
    grocery: 10, // Grocery & Food
    beauty: 30, // Beauty & Cosmetics
    health: 25, // Health & Personal Care / Sports & Fitness
    baby: 25, // Baby & Kids Products
    sports: 25, // Sports & Fitness
    auto: 20, // Automotive & Car Accessories
    books: 20, // Books & Stationery
    furniture: 25, // Furniture & Home Decor
    toys: 25, // Toys & Games
    jewellery: 30, // Watches & Jewelry
  };
  for (const [id, pct] of Object.entries(categoryCommission)) {
    await prisma.category.updateMany({ where: { id, commissionPct: null }, data: { commissionPct: pct } });
  }

  console.log(
    `Seeded ${CATEGORIES.length} categories, ${all.length + demoListings.length} products, ${seedReviews.length} reviews, admin + seller, ${ranks.length} ranks.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
