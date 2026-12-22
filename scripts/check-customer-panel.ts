/* End-to-end check of the client's 21-12-2026 test feedback: coins on Solangi's own products,
   expected coins on open orders, returns after delivery, coupons shown to customers.
   Run against a local build started with SOLANGI_FORCE_DEMO_OTP=1 (code 123456):
   DATABASE_URL=file:... npx tsx scripts/check-customer-panel.ts http://localhost:3100
   It creates test users (phones 032155501xx) and coupons — never point it at the live site. */
import { PrismaClient } from "@prisma/client";
const BASE = process.argv[2];
const prisma = new PrismaClient();
let pass = 0, fail = 0;
const check = (n: string, ok: boolean, x?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok ? "" : "  → " + JSON.stringify(x)}`); };
class B {
  cookie = "";
  async call(method: string, path: string, body?: unknown) {
    const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie: this.cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const kv = c.split(";")[0]; if (kv.startsWith("solangi_session=")) this.cookie = kv; }
    const t = await r.text(); let d: any = t; try { d = JSON.parse(t); } catch {}
    return { status: r.status, data: d };
  }
}
async function main() {
  const PH = "03215550101";
  await prisma.user.deleteMany({ where: { phone: PH } });
  await prisma.otpChallenge.deleteMany({ where: { phone: PH } });
  await prisma.coupon.deleteMany({ where: { code: { in: ["E2ESHOW", "E2EHIDE"] } } });
  const c = new B();
  await c.call("POST", "/api/auth/register", { name: "Coin Tester", phone: PH, email: "e2e.coins@example.test", password: "Secret123" });
  let r = await c.call("POST", "/api/auth/verify-otp", { phone: PH, code: "123456", purpose: "register" });
  check("customer signed up", r.status === 200, r);

  const own = await prisma.product.findFirstOrThrow({ where: { sellerId: null, status: "active", stock: { gt: 2 }, pricePkr: { gt: 1000 } }, include: { category: true } });
  const addr = await c.call("POST", "/api/account/addresses", { label: "Home", line1: "House 1, Street 2", city: "Kashmore", phone: PH, isDefault: true });
  r = await c.call("POST", "/api/orders", { lines: [{ productId: own.id, qty: 1 }], customerName: "Coin Tester", phone: PH, address: "House 1, Street 2, Kashmore", city: "Kashmore", addressLabel: "House 1, Street 2, Kashmore" });
  check("order for a Solangi-owned product placed", r.status === 200, r);
  const orderId = r.data.order?.id;
  r = await c.call("GET", "/api/orders");
  const mine = r.data.orders.find((o: any) => o.id === orderId);
  const pct = own.category?.commissionPct ?? 10;
  const expected = Math.floor((Math.round((own.pricePkr * pct) / 100) * 20) / 50);
  check(`open order shows expected coins (${expected})`, mine?.coinsExpected === expected && expected > 0, mine);
  check("open order can't be returned yet", mine?.canReturn === false, mine);

  // Deliver as admin
  const admin = await prisma.user.findFirstOrThrow({ where: { role: "admin" } });
  await prisma.otpChallenge.deleteMany({ where: { phone: admin.phone } });
  const a = new B();
  r = await a.call("POST", "/api/auth/admin-login", { login: admin.phone, password: "AdminPass1" });
  if (r.status !== 200) {
    await a.call("POST", "/api/auth/admin-reset", { action: "request", login: admin.phone });
    r = await a.call("POST", "/api/auth/admin-reset", { action: "confirm", login: admin.phone, code: "123456", password: "AdminPass1" });
  }
  check("admin signed in", r.status === 200, r);
  for (const st of ["packed", "shipped", "delivered"]) {
    r = await a.call("PATCH", `/api/orders/${orderId}`, { status: st });
    if (r.status !== 200) { check(`admin sets ${st}`, false, r); break; }
  }
  r = await c.call("GET", "/api/orders");
  const done = r.data.orders.find((o: any) => o.id === orderId);
  check("Solangi-owned product now earns coins on delivery", done?.coinsAwarded === expected, done);
  check("delivered order can be returned", done?.canReturn === true, done);
  r = await c.call("GET", "/api/rewards");
  check("coins in balance", r.data.coinBalance === expected, r.data.coinBalance);

  // Coupons
  await a.call("POST", "/api/admin/coupons", { code: "E2ESHOW", kind: "percent", value: 10, minOrderPkr: 0, perUserLimit: 1, active: true, showToCustomers: true, description: "Test offer" });
  r = await a.call("POST", "/api/admin/coupons", { code: "E2EHIDE", kind: "fixed", value: 100, minOrderPkr: 0, perUserLimit: 1, active: true, showToCustomers: false });
  check("admin creates coupons", r.status === 200, r);
  r = await c.call("GET", "/api/coupons");
  const codes = (r.data.coupons ?? []).map((x: any) => x.code);
  check("customer sees shown coupon, not the private one", codes.includes("E2ESHOW") && !codes.includes("E2EHIDE"), r.data);
  check("uses left = 1", r.data.coupons.find((x: any) => x.code === "E2ESHOW")?.usesLeft === 1);
  r = await new B().call("GET", "/api/coupons");
  check("coupons need sign-in", r.status === 401, r.status);
  r = await c.call("POST", "/api/orders", { lines: [{ productId: own.id, qty: 1 }], customerName: "Coin Tester", phone: PH, address: "House 1, Street 2, Kashmore", city: "Kashmore", addressLabel: "House 1, Street 2, Kashmore", couponCode: "E2ESHOW" });
  check("order with the shown coupon", r.status === 200 && r.data.order?.discountPkr > 0, r);
  r = await c.call("GET", "/api/coupons");
  check("after use, uses left = 0", r.data.coupons.find((x: any) => x.code === "E2ESHOW")?.usesLeft === 0, r.data);
  // Quantity limits per order
  r = await a.call("PATCH", `/api/admin/products/${own.id}`, { minQty: 2, maxQty: 3 });
  check("admin sets min 2 / max 3 per order", r.status === 200, r);
  r = await a.call("PATCH", `/api/admin/products/${own.id}`, { minQty: 5, maxQty: 3 });
  check("max below min is rejected", r.status === 400, r);
  const place = (qty: number) => c.call("POST", "/api/orders", { lines: [{ productId: own.id, qty }], customerName: "Coin Tester", phone: PH, addressLabel: "House 1, Street 2, Kashmore" });
  r = await place(1);
  check("ordering 1 when the minimum is 2 is refused", r.status === 409 && /at least 2/.test(r.data.error), r);
  r = await place(4);
  check("ordering 4 when the maximum is 3 is refused", r.status === 409 && /at most 3/.test(r.data.error), r);
  r = await place(3);
  check("ordering 3 is accepted", r.status === 200, r);
  r = await c.call("GET", `/api/products?ids=${own.id}`);
  check("product API returns the limits for the cart", r.data.products?.[0]?.minQty === 2 && r.data.products?.[0]?.maxQty === 3, r.data);
  await a.call("PATCH", `/api/admin/products/${own.id}`, { minQty: null, maxQty: null });
  void addr;
  console.log(`\n${pass}/${pass + fail} passed`);
  await prisma.$disconnect(); process.exit(fail ? 1 : 0);
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
