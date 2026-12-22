import type { ModeId } from "@/lib/categories";
import type { PriceOption } from "@/lib/pricing";
import type { ListingDetails } from "@/lib/listing-schema";

export type DemoProduct = {
  id: string;
  name: string;
  categoryId: string;
  category: string;
  pricePkr: number;
  oldPricePkr?: number;
  discountLabel?: string;
  rating: number;
  description: string;
  seller: string;
  stockLabel: string;
  /** Defaults to retail when omitted. */
  mode?: ModeId;
  minQty?: number;
  maxQty?: number;
  /** Units left; the quantity picker never goes above it */
  stock?: number;
  condition?: string;
  serviceArea?: string;
  imageUrl?: string;
  /** All photos, main one first (only when there is more than one) */
  images?: string[];
  /** Ways to buy it, when the unit price or limits depend on the quantity */
  options?: PriceOption[];
  /** Shop sections this product also shows in, through approved offers in other models */
  alsoIn?: { mode: ModeId; pricePkr: number; minQty: number }[];
  details?: ListingDetails;
  /** True when a seller account owns the row. */
  sellerOwned?: boolean;
};

export function productMode(product: DemoProduct): ModeId {
  return product.mode ?? "retail";
}

/** Seed retail catalog — Module 2. Photos remain placeholders. */
export const CATALOG: DemoProduct[] = [
  {
    id: "comp-headset",
    name: "Wireless noise-cancel headset",
    categoryId: "computers",
    category: "Computers & Laptops",
    pricePkr: 11200,
    oldPricePkr: 13650,
    discountLabel: "−18%",
    rating: 4,
    description: "Over-ear wireless headset with active noise cancelling. Demo retail listing for Solangi.",
    seller: "TechNest Store",
    stockLabel: "In stock",
  },
  {
    id: "comp-laptop-sleeve",
    name: "15\" laptop sleeve · padded",
    categoryId: "computers",
    category: "Computers & Laptops",
    pricePkr: 2490,
    rating: 5,
    description: "Padded sleeve for 15-inch notebooks. Placeholder product for category review.",
    seller: "TechNest Store",
    stockLabel: "In stock",
  },
  {
    id: "fashion-kurta",
    name: "Linen blend kurta set",
    categoryId: "fashion",
    category: "Fashion & Clothing",
    pricePkr: 4290,
    oldPricePkr: 5950,
    discountLabel: "−28%",
    rating: 4,
    description: "Breathable linen-blend kurta set. Flash demo SKU for retail homepage.",
    seller: "Solangi Fashion Hub",
    stockLabel: "Limited",
  },
  {
    id: "fashion-scarf",
    name: "Printed chiffon scarf",
    categoryId: "fashion",
    category: "Fashion & Clothing",
    pricePkr: 1290,
    rating: 4,
    description: "Lightweight printed scarf. Seed listing for Fashion & Clothing.",
    seller: "Solangi Fashion Hub",
    stockLabel: "In stock",
  },
  {
    id: "shoes-bag",
    name: "Leather crossbody bag",
    categoryId: "shoes",
    category: "Shoes & Bags",
    pricePkr: 6750,
    rating: 4,
    description: "Everyday crossbody bag in faux leather finish.",
    seller: "Urban Carry",
    stockLabel: "In stock",
  },
  {
    id: "shoes-sneakers",
    name: "Everyday knit sneakers",
    categoryId: "shoes",
    category: "Shoes & Bags",
    pricePkr: 4990,
    rating: 5,
    description: "Comfort knit sneakers for daily wear.",
    seller: "Urban Carry",
    stockLabel: "In stock",
  },
  {
    id: "home-dinner",
    name: "Ceramic dinner set · 16 pcs",
    categoryId: "home",
    category: "Home & Kitchen",
    pricePkr: 7890,
    oldPricePkr: 9290,
    discountLabel: "−15%",
    rating: 5,
    description: "16-piece ceramic dinner set for family meals.",
    seller: "HomeCraft PK",
    stockLabel: "In stock",
  },
  {
    id: "home-kettle",
    name: "Stainless electric kettle",
    categoryId: "home",
    category: "Home & Kitchen",
    pricePkr: 3590,
    rating: 4,
    description: "1.7L electric kettle. Demo retail product.",
    seller: "HomeCraft PK",
    stockLabel: "In stock",
  },
  {
    id: "grocery-basmati",
    name: "Premium basmati · 5 kg",
    categoryId: "grocery",
    category: "Grocery & Food",
    pricePkr: 2850,
    rating: 5,
    description: "Aged basmati rice, 5 kg pack.",
    seller: "Pantry Lane",
    stockLabel: "In stock",
  },
  {
    id: "grocery-honey",
    name: "Natural honey · 500 g",
    categoryId: "grocery",
    category: "Grocery & Food",
    pricePkr: 1450,
    rating: 5,
    description: "Pure honey jar for everyday use.",
    seller: "Pantry Lane",
    stockLabel: "In stock",
  },
  {
    id: "beauty-trio",
    name: "Herbal skincare trio",
    categoryId: "beauty",
    category: "Beauty & Personal Care",
    pricePkr: 2490,
    oldPricePkr: 3190,
    discountLabel: "−22%",
    rating: 4,
    description: "Cleanser, toner, and moisturizer set.",
    seller: "Glow Bar",
    stockLabel: "In stock",
  },
  {
    id: "beauty-soap",
    name: "Goat milk soap pack · 3",
    categoryId: "beauty",
    category: "Beauty & Personal Care",
    pricePkr: 890,
    rating: 4,
    description: "Gentle soap trio for daily care.",
    seller: "Glow Bar",
    stockLabel: "In stock",
  },
  {
    id: "health-bands",
    name: "Resistance band set",
    categoryId: "health",
    category: "Health & Fitness",
    pricePkr: 1890,
    rating: 4,
    description: "Multi-level resistance bands for home workouts.",
    seller: "FitHouse",
    stockLabel: "In stock",
  },
  {
    id: "health-bottle",
    name: "Insulated sports bottle · 750 ml",
    categoryId: "health",
    category: "Health & Fitness",
    pricePkr: 1650,
    rating: 5,
    description: "Keeps drinks cold for hours.",
    seller: "FitHouse",
    stockLabel: "In stock",
  },
  {
    id: "baby-romper",
    name: "Soft cotton romper pack",
    categoryId: "baby",
    category: "Baby & Kids",
    pricePkr: 1890,
    rating: 5,
    description: "Soft cotton rompers, pack of three.",
    seller: "Little Nest",
    stockLabel: "In stock",
  },
  {
    id: "baby-blanket",
    name: "Muslin swaddle blanket",
    categoryId: "baby",
    category: "Baby & Kids",
    pricePkr: 1290,
    rating: 5,
    description: "Breathable muslin swaddle.",
    seller: "Little Nest",
    stockLabel: "In stock",
  },
  {
    id: "sports-yoga",
    name: "Yoga mat · non-slip",
    categoryId: "sports",
    category: "Sports & Outdoor",
    pricePkr: 3200,
    rating: 4,
    description: "Non-slip yoga mat with carry strap.",
    seller: "Trail & Field",
    stockLabel: "In stock",
  },
  {
    id: "sports-ball",
    name: "Training football · size 5",
    categoryId: "sports",
    category: "Sports & Outdoor",
    pricePkr: 2100,
    rating: 4,
    description: "Durable training football.",
    seller: "Trail & Field",
    stockLabel: "In stock",
  },
  {
    id: "auto-mount",
    name: "Car phone mount · magnetic",
    categoryId: "auto",
    category: "Automotive",
    pricePkr: 1450,
    rating: 4,
    description: "Magnetic dash mount for smartphones.",
    seller: "DriveKit",
    stockLabel: "In stock",
  },
  {
    id: "auto-charger",
    name: "Dual USB car charger",
    categoryId: "auto",
    category: "Automotive",
    pricePkr: 990,
    rating: 4,
    description: "Fast dual-port car charger.",
    seller: "DriveKit",
    stockLabel: "In stock",
  },
  {
    id: "agri-shears",
    name: "Garden pruning shears",
    categoryId: "agri",
    category: "Agriculture & Farming",
    pricePkr: 1750,
    rating: 4,
    description: "Steel pruning shears for home gardens.",
    seller: "Green Acre",
    stockLabel: "In stock",
  },
  {
    id: "agri-hose",
    name: "Expandable garden hose · 30 m",
    categoryId: "agri",
    category: "Agriculture & Farming",
    pricePkr: 4200,
    rating: 4,
    description: "Lightweight expandable hose kit.",
    seller: "Green Acre",
    stockLabel: "In stock",
  },
  {
    id: "ind-gloves",
    name: "Industrial safety gloves · pair",
    categoryId: "industrial",
    category: "Industrial & Machinery",
    pricePkr: 850,
    rating: 4,
    description: "Cut-resistant work gloves.",
    seller: "Forge Supply",
    stockLabel: "In stock",
  },
  {
    id: "ind-tape",
    name: "Heavy-duty duct tape · 3 pack",
    categoryId: "industrial",
    category: "Industrial & Machinery",
    pricePkr: 1190,
    rating: 5,
    description: "Workshop-grade duct tape multipack.",
    seller: "Forge Supply",
    stockLabel: "In stock",
  },
  {
    id: "con-cement",
    name: "Tile adhesive · 20 kg",
    categoryId: "construction",
    category: "Construction Materials",
    pricePkr: 2650,
    rating: 4,
    description: "Interior tile adhesive bag.",
    seller: "BuildRight",
    stockLabel: "In stock",
  },
  {
    id: "con-brush",
    name: "Paint brush set · 5 pcs",
    categoryId: "construction",
    category: "Construction Materials",
    pricePkr: 980,
    rating: 4,
    description: "Assorted paint brushes for finishing work.",
    seller: "BuildRight",
    stockLabel: "In stock",
  },
  {
    id: "books-story",
    name: "Urdu & English story set",
    categoryId: "books",
    category: "Books & Education",
    pricePkr: 2100,
    rating: 5,
    description: "Bilingual children’s story collection.",
    seller: "Page & Pen",
    stockLabel: "In stock",
  },
  {
    id: "books-notebook",
    name: "Ruled notebook pack · 4",
    categoryId: "books",
    category: "Books & Education",
    pricePkr: 760,
    rating: 5,
    description: "A5 ruled notebooks for school and office.",
    seller: "Page & Pen",
    stockLabel: "In stock",
  },
  {
    id: "furn-side",
    name: "Oak-finish side table",
    categoryId: "furniture",
    category: "Furniture",
    pricePkr: 15900,
    rating: 5,
    description: "Compact side table with oak-look finish.",
    seller: "Atelier Home",
    stockLabel: "In stock",
  },
  {
    id: "furn-shelf",
    name: "Wall shelf · 3 tier",
    categoryId: "furniture",
    category: "Furniture",
    pricePkr: 5490,
    rating: 4,
    description: "Three-tier wall shelf for living spaces.",
    seller: "Atelier Home",
    stockLabel: "In stock",
  },
  {
    id: "toys-blocks",
    name: "Wooden building blocks · 50 pcs",
    categoryId: "toys",
    category: "Toys & Games",
    pricePkr: 2890,
    rating: 5,
    description: "Natural wood block set for creative play.",
    seller: "PlayCircle",
    stockLabel: "In stock",
  },
  {
    id: "toys-puzzle",
    name: "Family board puzzle · 500 pcs",
    categoryId: "toys",
    category: "Toys & Games",
    pricePkr: 1650,
    rating: 4,
    description: "500-piece puzzle for family nights.",
    seller: "PlayCircle",
    stockLabel: "In stock",
  },
  {
    id: "jew-watch",
    name: "Minimal gold-tone watch",
    categoryId: "jewellery",
    category: "Jewellery & Watches",
    pricePkr: 9800,
    rating: 4,
    description: "Minimal analog watch with gold-tone case.",
    seller: "Lumen Time",
    stockLabel: "In stock",
  },
  {
    id: "jew-bangle",
    name: "Hammered bangle pair",
    categoryId: "jewellery",
    category: "Jewellery & Watches",
    pricePkr: 3200,
    rating: 5,
    description: "Everyday hammered metal bangles.",
    seller: "Lumen Time",
    stockLabel: "In stock",
  },
];

export function getProductById(id: string): DemoProduct | undefined {
  return CATALOG.find((p) => p.id === id);
}

export function getProductsByCategory(categoryId: string): DemoProduct[] {
  return CATALOG.filter((p) => p.categoryId === categoryId);
}

export const FLASH_PRODUCTS = CATALOG.filter((p) =>
  ["fashion-kurta", "home-dinner", "beauty-trio", "comp-headset"].includes(p.id),
);

export const FEATURED_PRODUCTS = CATALOG.filter((p) =>
  ["furn-side", "shoes-bag", "grocery-basmati", "jew-watch"].includes(p.id),
);

export const TRENDING_PRODUCTS = CATALOG.filter((p) =>
  ["baby-romper", "sports-yoga", "auto-mount", "books-story"].includes(p.id),
);
