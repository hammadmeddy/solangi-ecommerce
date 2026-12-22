import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { getActiveSession } from "@/lib/api-auth";
import { coinsForOrder } from "@/lib/coins";
import { commissionPctFor, OrderError, returnWindowDays, toClientOrder } from "@/lib/order-map";
import { checkCoupon, claimCoupon, CouponError } from "@/lib/coupons";
import { notify } from "@/lib/notify";
import { awaySellers } from "@/lib/seller-settings";
import { acceptHours } from "@/lib/seller-orders";
import { claimCampaign } from "@/lib/campaigns";
import { logActivity } from "@/lib/activity";
import { postWallet, WalletError } from "@/lib/wallet";
import { allowedText, priceOptions, quote } from "@/lib/pricing";
import { CoinError, coinSettings, postCoins, redeemable } from "@/lib/coins";

// Prices, totals and sellers are worked out here from the database. The
// client only says which products, how many, and where to deliver.
const placeSchema = z.object({
  addressLabel: z.string().min(3).max(240),
  /** Only when the bill goes to another address */
  billingLabel: z.string().max(240).optional(),
  customerName: z.string().max(80).optional(),
  phone: z.string().max(20).optional(),
  payment: z.literal("COD").optional(),
  couponCode: z.string().trim().max(40).optional(),
  /** Pay as much as possible from the wallet; any rest is cash on delivery. */
  useWallet: z.boolean().optional(),
  /** Spend SBI Coins on this order (up to the admin's limit) */
  useCoins: z.boolean().optional(),
  /** Instructions for the seller or rider */
  note: z.string().trim().max(180).optional(),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1),
        qty: z.number().int().positive().max(999),
      }),
    )
    .min(1)
    .max(50),
});

export async function GET() {
  const session = await getActiveSession();
  if (!session) return jsonError("Unauthorized", 401);

  const [orders, windowDays] = await Promise.all([
    prisma.order.findMany({
      where: session.role === "admin" ? {} : { userId: session.sub },
      include: { items: true, returns: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    returnWindowDays(),
  ]);

  const open = new Set(["placed", "confirmed", "packed", "shipped", "processing"]);
  const expected = new Map<string, number>();
  if (session.role !== "admin") {
    for (const o of orders) {
      if (open.has(o.status) && o.userId) expected.set(o.id, await coinsForOrder(o.items));
    }
  }
  return jsonOk({
    ...(session.role === "admin" ? { acceptHours: await acceptHours() } : {}),
    orders: orders.map((o) =>
      toClientOrder(o, { returnWindowDays: windowDays, coinsExpected: expected.get(o.id) ?? 0 }),
    ),
  });
}

export async function POST(req: Request) {
  const session = await getActiveSession();
  const parsed = placeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid order payload", 400);

  // The column holds 191 characters: say so instead of failing while saving.
  if (parsed.data.addressLabel.length > 190 || (parsed.data.billingLabel?.length ?? 0) > 190) {
    return jsonError("This address is too long. Shorten it in your address book and try again.", 400);
  }

  // Merge repeated products into one line.
  const qtyById = new Map<string, number>();
  for (const line of parsed.data.lines) {
    qtyById.set(line.productId, (qtyById.get(line.productId) ?? 0) + line.qty);
  }

  const lowStock: { sellerId: string; name: string; left: number }[] = [];
  try {
    const order = await prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: [...qtyById.keys()] } },
        include: { offers: true },
      });
      const byId = new Map(products.map((p) => [p.id, p]));

      const items: {
        productId: string;
        name: string;
        qty: number;
        pricePkr: number;
        sellerId: string | null;
        commissionPkr: number;
        model: string | null;
        sellerOffPkr: number;
        campaignId: string | null;
        campaignOffPkr: number;
      }[] = [];
      /** Commission % by line, to work it out again after a seller's coupon */
      const pctOf: number[] = [];
      const away = await awaySellers(products.map((p) => p.sellerId), tx);

      for (const [productId, qty] of qtyById) {
        const product = byId.get(productId);
        if (!product || product.status !== "active") {
          throw new OrderError(`${product?.name ?? "A product"} is no longer available`);
        }
        if (product.sellerId && away.has(product.sellerId)) {
          throw new OrderError(`${product.name}: ${product.sellerName} is not taking orders right now`);
        }
        const options = priceOptions(product);
        const price = quote(options, qty);
        if (!price) {
          if (options.length > 1) throw new OrderError(`${product.name}: order ${allowedText(options)}`);
          throw new OrderError(
            qty < options[0].min
              ? `${product.name}: order at least ${options[0].min}`
              : `${product.name}: at most ${options[0].max} per order`,
          );
        }
        if (product.stock < qty) {
          throw new OrderError(
            product.stock > 0
              ? `Only ${product.stock} left of ${product.name}`
              : `${product.name} is out of stock`,
          );
        }
        // Conditional decrement so two buyers cannot take the last unit.
        const updated = await tx.product.updateMany({
          where: { id: productId, stock: { gte: qty } },
          data: { stock: { decrement: qty } },
        });
        if (updated.count !== 1) throw new OrderError(`${product.name} just sold out`);
        const left = product.stock - qty;
        if (left === 0) {
          await tx.product.update({
            where: { id: productId },
            data: { stockLabel: "Out of stock", status: "out" },
          });
        }

        if (product.sellerId && (left === 0 || (product.lowStockAt != null && left <= product.lowStockAt))) {
          lowStock.push({ sellerId: product.sellerId, name: product.name, left });
        }

        const pct = await commissionPctFor(product.sellerId, product.categoryId, tx, price.model);
        const lineTotal = price.unitPkr * qty;
        const campaign = await claimCampaign(product, price, qty, tx);
        pctOf.push(pct);
        items.push({
          productId,
          name: product.name,
          qty,
          pricePkr: price.unitPkr,
          sellerId: product.sellerId,
          model: price.model,
          commissionPkr: Math.round((lineTotal * pct) / 100),
          sellerOffPkr: 0,
          campaignId: campaign?.id ?? null,
          campaignOffPkr: campaign?.offPkr ?? 0,
        });
      }

      const subtotalPkr = items.reduce((sum, i) => sum + i.pricePkr * i.qty, 0);
      // Solangi carries its own coupons: sellers are still paid on full line prices.
      let couponCode: string | null = null;
      let discountPkr = 0;
      if (parsed.data.couponCode) {
        const checked = await checkCoupon(parsed.data.couponCode, session?.sub, items.map((i) => ({ sellerId: i.sellerId, amountPkr: i.pricePkr * i.qty })), tx);
        await claimCoupon(checked.coupon, tx);
        couponCode = checked.coupon.code;
        discountPkr = checked.discountPkr;
        // The seller pays for their own coupon: it comes off their lines before commission.
        if (checked.coupon.sellerId) {
          const mine = items.map((i, n) => ({ i, n })).filter(({ i }) => i.sellerId === checked.coupon.sellerId);
          const total = mine.reduce((sum, { i }) => sum + i.pricePkr * i.qty, 0);
          let rest = discountPkr;
          mine.forEach(({ i, n }, at) => {
            const lineTotal = i.pricePkr * i.qty;
            const off = at === mine.length - 1 ? rest : Math.floor((discountPkr * lineTotal) / total);
            rest -= off;
            i.sellerOffPkr = off;
            i.commissionPkr = Math.round(((lineTotal - off) * pctOf[n]) / 100);
          });
        }
      }
      // SBI Coins come off after the coupon; like coupons, Solangi carries the discount.
      let coinsRedeemed = 0;
      let coinDiscountPkr = 0;
      if (parsed.data.useCoins && session?.sub) {
        const me = await tx.user.findUnique({ where: { id: session.sub }, select: { coinBalance: true } });
        const r = redeemable(me?.coinBalance ?? 0, subtotalPkr - discountPkr, await coinSettings(tx));
        coinsRedeemed = r.coins;
        coinDiscountPkr = r.discountPkr;
      }
      const totalPkr = subtotalPkr - discountPkr - coinDiscountPkr;

      let walletPaidPkr = 0;
      if (parsed.data.useWallet && session?.sub) {
        const me = await tx.user.findUnique({
          where: { id: session.sub },
          select: { walletBalancePkr: true },
        });
        walletPaidPkr = Math.max(0, Math.min(me?.walletBalancePkr ?? 0, totalPkr));
      }
      const itemCount = items.reduce((sum, i) => sum + i.qty, 0);
      const summary = items
        .map((i) => `${i.name} × ${i.qty}`)
        .join(" · ")
        .slice(0, 180);

      let publicId = "";
      for (let attempt = 0; attempt < 5 && !publicId; attempt++) {
        const candidate = `SE-${100000 + Math.floor(Math.random() * 900000)}`;
        const clash = await tx.order.findUnique({ where: { publicId: candidate } });
        if (!clash) publicId = candidate;
      }
      if (!publicId) throw new Error("Could not allocate order number");

      const created = await tx.order.create({
        data: {
          publicId,
          userId: session?.sub,
          totalPkr,
          itemCount,
          summary,
          payment: walletPaidPkr > 0 && walletPaidPkr === totalPkr ? "WALLET" : "COD",
          couponCode,
          discountPkr,
          walletPaidPkr,
          coinsRedeemed,
          coinDiscountPkr,
          addressLabel: parsed.data.addressLabel,
          billingLabel: parsed.data.billingLabel?.trim() ?? "",
          customerNote: parsed.data.note ?? "",
          events: { create: { action: "placed", actorRole: "customer", actorId: session?.sub } },
          customerName: parsed.data.customerName || session?.name,
          phone: parsed.data.phone || session?.phone,
          items: { create: items },
        },
        include: { items: true },
      });
      if (coinsRedeemed > 0 && session?.sub) {
        await postCoins(tx, {
          userId: session.sub,
          amount: -coinsRedeemed,
          kind: "redeemed",
          refType: "order",
          refId: publicId,
        });
      }
      if (walletPaidPkr > 0 && session?.sub) {
        await postWallet(tx, {
          userId: session.sub,
          amountPkr: -walletPaidPkr,
          kind: "order_payment",
          refType: "order",
          refId: publicId,
        });
      }
      return created;
    });

    if (session?.sub) {
      await prisma.cartItem.deleteMany({ where: { userId: session.sub } });
      await logActivity(session.sub, "order_placed", order.publicId, req);
      await notify(session.sub, {
        type: "order_placed",
        order: order.publicId,
        totalPkr: order.totalPkr,
        walletPaidPkr: order.walletPaidPkr,
      });
    }

    for (const sellerId of new Set(order.items.map((i) => i.sellerId))) {
      await notify(sellerId, { type: "seller_update", what: "order", name: order.publicId, status: "new" });
    }
    for (const s of lowStock) {
      await notify(s.sellerId, { type: "seller_update", what: "stock", name: s.name, status: s.left === 0 ? "out" : "low", left: s.left });
    }

    return jsonOk({ order: toClientOrder(order) });
  } catch (err) {
    if (err instanceof OrderError) return jsonError(err.message, 409);
    if (err instanceof CouponError) return jsonError(err.message, 409);
    if (err instanceof WalletError) return jsonError(err.message, 409);
    if (err instanceof CoinError) return jsonError(err.message, 409);
    console.error(err);
    return jsonError("Could not place order", 500);
  }
}
