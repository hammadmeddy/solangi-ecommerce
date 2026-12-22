/* End-to-end check of the seller panel: business types, marketplace models and listings.
   Run against a local build started with SOLANGI_FORCE_DEMO_OTP=1 (code 123456):
   DATABASE_URL=file:... npx tsx scripts/check-seller-panel.ts http://localhost:3100
   It creates test users (phones 032155502xx), listings and orders — never point it at the live site. */
import { PrismaClient } from "@prisma/client";
const BASE = process.argv[2];
const prisma = new PrismaClient();
let pass = 0, fail = 0;
const check = (n: string, ok: boolean, x?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok ? "" : "  → " + JSON.stringify(x)?.slice(0, 500)}`); };
class B {
  cookie = "";
  async call(method: string, path: string, body?: unknown) {
    const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie: this.cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const kv = c.split(";")[0]; if (kv.startsWith("solangi_session=")) this.cookie = kv; }
    const t = await r.text(); let d: any = t; try { d = JSON.parse(t); } catch {}
    return { status: r.status, data: d, headers: r.headers };
  }
}
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF").toString("base64")}`;
const PHONES = ["03215550201", "03215550202", "03215550203"];
const listing = (over: object = {}) => ({ model: "b2c", kind: "product", name: "E2E Lamp", categoryId: "computers", pricePkr: 1000, stock: 50, description: "A lamp", ...over });

async function signUp(phone: string, name: string) {
  const b = new B();
  await b.call("POST", "/api/auth/register", { name, phone, email: `${phone}@example.test`, password: "Secret123" });
  const r = await b.call("POST", "/api/auth/verify-otp", { phone, code: "123456", purpose: "register" });
  if (r.status !== 200) throw new Error(`sign-up failed: ${JSON.stringify(r.data)}`);
  return b;
}

async function main() {
  const old = await prisma.user.findMany({ where: { phone: { in: PHONES } }, select: { id: true } });
  const ids = old.map((u) => u.id);
  await prisma.product.deleteMany({ where: { sellerId: { in: ids } } });
  await prisma.order.deleteMany({ where: { userId: { in: ids } } });
  // Earlier runs left orders and wallet rows behind: free the phone numbers instead of deleting the users.
  for (const id of ids) await prisma.user.update({ where: { id }, data: { phone: `old-${id}`, email: null } });
  await prisma.sellerStore.deleteMany({ where: { userId: { in: ids } } });
  await prisma.otpChallenge.deleteMany({ where: { phone: { in: PHONES } } });
  await prisma.modelCommission.deleteMany();
  await prisma.coupon.deleteMany({ where: { code: "E2ETIER" } });

  const admin = await prisma.user.findFirstOrThrow({ where: { role: "admin" } });
  const a = new B();
  let r = await a.call("POST", "/api/auth/admin-login", { login: admin.phone, password: "AdminPass1" });
  if (r.status !== 200) {
    await prisma.otpChallenge.deleteMany({ where: { phone: admin.phone } });
    await a.call("POST", "/api/auth/admin-reset", { action: "request", login: admin.phone });
    r = await a.call("POST", "/api/auth/admin-reset", { action: "confirm", login: admin.phone, code: "123456", password: "AdminPass1" });
  }
  check("admin signed in", r.status === 200, r);

  const [s, s2, buyer] = [await signUp(PHONES[0], "Seller One"), await signUp(PHONES[1], "Seller Two"), await signUp(PHONES[2], "Buyer One")];
  const apply = (b: B, name: string, primaryType: string) => b.call("POST", "/api/seller/apply", { name, city: "Kashmore", phone: "03215550201", cnic: "43101-1234567-1", bio: "We sell good things here", primaryType });
  r = await apply(s, "E2E Wholesale", "wholesale");
  check("seller applies as wholesale", r.status === 201, r);
  r = await s.call("GET", "/api/seller/business");
  check("no seller tools before approval", r.status === 403, r.status);
  await apply(s2, "E2E Retail", "retail");
  for (const phone of PHONES.slice(0, 2)) {
    const store = await prisma.sellerStore.findFirstOrThrow({ where: { user: { phone } } });
    r = await a.call("PATCH", `/api/admin/sellers/${store.id}`, { action: "approve" });
    check(`store approved (${store.name})`, r.status === 200, r);
  }
  const login = (phone: string, b: B) => b.call("POST", "/api/auth/login", { login: phone, phone, password: "Secret123" });
  if ((await s.call("GET", "/api/seller/business")).status !== 200) { await login(PHONES[0], s); await login(PHONES[1], s2); }
  const sellerId = (await prisma.user.findUniqueOrThrow({ where: { phone: PHONES[0] } })).id;

  // ---- B: business types
  r = await s.call("GET", "/api/seller/business");
  check("first type is approved with the store and opens B2B", r.data.types?.length === 1 && r.data.types[0].type === "wholesale" && r.data.types[0].status === "approved" && r.data.liveModels.join() === "b2b", r);
  r = await s.call("POST", "/api/seller/business", { type: "retail", action: "add" });
  check("second type added as draft", r.data.types?.find((t: any) => t.type === "retail")?.status === "draft", r);
  r = await s.call("POST", "/api/seller/business", { type: "retail", action: "add" });
  check("same type can't be added twice", r.status === 409, r);
  r = await s.call("POST", "/api/seller/models", { model: "b2c", action: "request" });
  check("model needs an approved type first", r.status === 409 || r.status === 400 || r.status === 403, r);
  const profile = { storeName: "E2E Retail", contactPhone: "03215550201", ownerName: "Seller One", cnic: "43101-1234567-1", province: "Sindh", city: "Kashmore", address: "Main bazaar", activity: "Shop", categories: ["computers"] };
  r = await s.call("POST", "/api/seller/business", { type: "retail", action: "submit", profile });
  check("submit without documents is refused", r.status === 400, r);
  r = await s.call("POST", "/api/seller/business", { type: "retail", action: "save", profile });
  check("draft information saved", r.data.types?.find((t: any) => t.type === "retail")?.profile.ownerName === "Seller One", r);
  r = await s.call("POST", "/api/seller-documents", { type: "retail", kind: "cnic", fileName: "x.html", dataUrl: `data:text/html;base64,${Buffer.from("<script>").toString("base64")}` });
  check("HTML file refused as document", r.status === 400, r);
  r = await s.call("POST", "/api/seller-documents", { type: "retail", kind: "cnic", fileName: "cnic.pdf", dataUrl: PDF });
  const doc = r.data.types?.find((t: any) => t.type === "retail")?.documents[0];
  check("document uploaded", r.status === 201 && doc?.kind === "cnic", r);
  r = await s.call("GET", `/api/seller-documents/${doc.id}`);
  check("owner opens the document, never cached", r.status === 200 && r.headers.get("cache-control") === "private, no-store", r.status);
  check("another seller can't open it", (await s2.call("GET", `/api/seller-documents/${doc.id}`)).status === 404);
  check("a customer can't open it", [401, 403].includes((await buyer.call("GET", `/api/seller-documents/${doc.id}`)).status));
  check("a visitor can't open it", (await new B().call("GET", `/api/seller-documents/${doc.id}`)).status === 401);
  check("admin opens it", (await a.call("GET", `/api/seller-documents/${doc.id}`)).status === 200);
  check("another seller can't delete it", (await s2.call("DELETE", `/api/seller-documents/${doc.id}`)).status === 404);
  r = await s.call("POST", "/api/seller/business", { type: "retail", action: "submit" });
  check("sent for approval", r.data.types?.find((t: any) => t.type === "retail")?.status === "pending", r);
  check("locked while reviewed", (await s.call("POST", "/api/seller/business", { type: "retail", action: "save", profile: { city: "X" } })).status === 409);
  check("seller can't use the admin API", (await s.call("PATCH", "/api/admin/seller-business", {})).status === 403);
  const typeRow = async (type: string) => prisma.sellerType.findUniqueOrThrow({ where: { userId_type: { userId: sellerId, type } } });
  const decide = async (type: string, action: string, note?: string) => a.call("PATCH", "/api/admin/seller-business", { scope: "type", id: (await typeRow(type)).id, action, note });
  r = await a.call("GET", "/api/admin/seller-business");
  check("admin sees it waiting", r.data.sellers?.some((x: any) => x.id === sellerId), r);
  check("asking for info needs a note", (await decide("retail", "info")).status === 400);
  await decide("retail", "info", "Clearer CNIC please");
  r = await s.call("GET", "/api/seller/business");
  check("seller sees the note", r.data.types.find((t: any) => t.type === "retail").adminNote === "Clearer CNIC please", r.data.types);
  await s.call("POST", "/api/seller/business", { type: "retail", action: "submit" });
  check("type approved", (await decide("retail", "approve")).status === 200 && (await typeRow("retail")).status === "approved");
  check("approved document can't be deleted", (await s.call("DELETE", `/api/seller-documents/${doc.id}`)).status === 409);
  await s.call("POST", "/api/seller/business", { type: "retail", action: "save", profile: { city: "Sukkur" } });
  check("edit after approval stays approved and is flagged", (await typeRow("retail")).status === "approved" && (await typeRow("retail")).changedSince);

  // ---- C: models
  r = await s.call("POST", "/api/seller/listings", listing());
  check("can't submit in a model that isn't approved", r.status === 409, r);
  r = await s.call("POST", "/api/seller/models", { model: "b2c", action: "request" });
  check("model requested", r.data.models?.find((m: any) => m.model === "b2c")?.status === "pending", r);
  const model = (m: string) => prisma.sellerModel.findUniqueOrThrow({ where: { userId_model: { userId: sellerId, model: m } } });
  const decideModel = async (m: string, action: string, note?: string) => a.call("PATCH", "/api/admin/seller-business", { scope: "model", id: (await model(m)).id, action, note });
  await decideModel("b2c", "approve");
  r = await s.call("GET", "/api/seller/business");
  check("B2C is live next to B2B", r.data.liveModels.includes("b2c") && r.data.liveModels.includes("b2b"), r.data.liveModels);

  // ---- D: listings
  r = await s.call("POST", "/api/seller/uploads", { dataUrl: PNG });
  const photo = r.data.url;
  check("photo uploaded", r.status === 200 && photo?.startsWith("/uploads/product/"), r);
  const photo2 = (await s.call("POST", "/api/seller/uploads", { dataUrl: PNG })).data.url;
  check("two photos get different names", photo !== photo2, photo2);
  check("someone else's photo path refused", (await s2.call("POST", "/api/seller/listings", listing({ images: [photo] }))).status === 400);
  check("outside photo link refused", (await s.call("POST", "/api/seller/listings", listing({ images: ["https://evil.test/x.png"] }))).status === 400);
  check("sale above the price refused", (await s.call("POST", "/api/seller/listings", listing({ salePricePkr: 1200 }))).status === 400);
  check("service in B2B refused", (await s.call("POST", "/api/seller/listings", listing({ model: "b2b", kind: "service" }))).status === 400);
  check("quantity price above the unit price refused", (await s.call("POST", "/api/seller/listings", listing({ priceTiers: [{ minQty: 5, pricePkr: 1100 }] }))).status === 400);
  const full = listing({
    sku: "E2E-1", images: [photo, photo2], priceTiers: [{ minQty: 5, pricePkr: 900 }], maxQty: 9, lowStockAt: 45,
    details: { brand: "Lumo", specs: [{ name: "Colour", value: "Blue" }] },
    offers: [{ model: "b2b", pricePkr: 700, minQty: 10, maxQty: null, priceTiers: [{ minQty: 20, pricePkr: 600 }] }],
  });
  r = await s.call("POST", "/api/seller/listings", full);
  const id = r.data.listing?.id;
  check("full listing waits for review", r.status === 201 && r.data.listing.status === "pending" && r.data.listing.offers[0].status === "pending", r);
  check("SKU can't be used twice", (await s.call("POST", "/api/seller/listings", full)).status === 409);
  check("not in the shop before approval", (await new B().call("GET", `/api/products?ids=${id}`)).data.products?.length === 0);
  check("another seller can't edit it", [403, 404].includes((await s2.call("PATCH", `/api/seller/listings/${id}`, full)).status));
  check("another seller can't read its history", (await s2.call("GET", `/api/seller/listings/${id}`)).status === 404);
  check("admin publishes it", (await a.call("PATCH", `/api/admin/products/${id}`, { status: "active" })).status === 200);

  const addr = "House 1, Street 2, Kashmore";
  await buyer.call("POST", "/api/account/addresses", { label: "Home", line1: "House 1, Street 2", city: "Kashmore", phone: PHONES[2], isDefault: true });
  const place = (qty: number, more: object = {}) => buyer.call("POST", "/api/orders", { lines: [{ productId: id, qty }], customerName: "Buyer One", phone: PHONES[2], address: addr, city: "Kashmore", addressLabel: addr, ...more });
  const line = async (orderId: string) => prisma.orderItem.findFirstOrThrow({ where: { productId: id, order: { publicId: orderId } } });
  r = await place(12);
  check("wholesale quantity refused while that offer waits", r.status === 409, r);
  const offer = await prisma.productOffer.findFirstOrThrow({ where: { productId: id } });
  await a.call("PATCH", `/api/admin/products/${id}`, { offer: { id: offer.id, status: "active" } });
  r = await a.call("PATCH", "/api/admin/model-commissions", { categoryId: "", rates: { c2c: null, c2b: null, b2c: 12, b2b: 4, d2c: null } });
  check("commission per model saved", r.data.rules?.length === 2, r);
  r = await s.call("GET", "/api/seller/commission-rates");
  check("seller sees the model rates", r.data.models?.find((m: any) => m.model === "b2b")?.rates[0].commissionPct === 4, r);
  const cases: [number, number, string, number][] = [[1, 1000, "b2c", 12], [5, 900, "b2c", 12], [10, 700, "b2b", 4], [20, 600, "b2b", 4]];
  for (const [qty, price, m, pct] of cases) {
    r = await place(qty);
    if (r.status !== 200) { check(`order of ${qty}`, false, r); continue; }
    const l = await line(r.data.order.id);
    check(`${qty} pcs → Rs ${price}, ${m}, ${pct}% commission`, l.pricePkr === price && l.model === m && l.commissionPkr === Math.round((qty * price * pct) / 100), l);
  }
  check("stock went down", (await prisma.product.findUniqueOrThrow({ where: { id } })).stock === 14);
  const notes = await prisma.notification.findMany({ where: { userId: sellerId } });
  check("seller told about new orders and low stock", notes.filter((n) => JSON.stringify(n).includes("stock")).length >= 1 && notes.filter((n) => JSON.stringify(n).includes("order")).length >= 4, notes.length);
  r = await a.call("POST", "/api/admin/coupons", { code: "E2ETIER", kind: "percent", value: 10, minOrderPkr: 0, perUserLimit: 1, active: true, showToCustomers: false });
  r = await buyer.call("POST", "/api/coupons/check", { code: "E2ETIER", lines: [{ productId: id, qty: 10 }] });
  check("coupon counts on the quantity price", r.data.discountPkr === 700, r);

  // Sale and edits
  r = await s.call("PATCH", `/api/seller/listings/${id}`, { ...full, stock: 14, salePricePkr: 800 });
  check("adding a sale keeps it on sale without review", r.data.listing?.status === "active" && r.data.listing.offers[0].status === "active", r);
  r = await buyer.call("GET", `/api/products?ids=${id}`);
  check("shop shows the sale price", r.data.products?.[0]?.pricePkr === 800, r.data.products?.[0]);
  r = await place(1);
  check("order uses the sale price", (await line(r.data.order.id)).pricePkr === 800, r);
  await s.call("PATCH", `/api/seller/listings/${id}`, { ...full, stock: 13, salePricePkr: 800, saleEndsAt: new Date(Date.now() - 1000).toISOString() });
  r = await buyer.call("GET", `/api/products?ids=${id}`);
  check("ended sale goes back to the regular price", r.data.products?.[0]?.pricePkr === 1000, r.data.products?.[0]);
  r = await s.call("PATCH", `/api/seller/listings/${id}`, { ...full, stock: 13, offers: [{ ...(full as any).offers[0], pricePkr: 750 }] });
  check("new wholesale price needs review, main listing stays", r.data.listing?.status === "active" && r.data.listing.offers[0].status === "pending", r);
  await a.call("PATCH", `/api/admin/products/${id}`, { offer: { id: offer.id, status: "active" } });
  const viewsBefore = (await prisma.product.findUniqueOrThrow({ where: { id } })).views;
  await new B().call("POST", `/api/products/${id}/view`);
  r = await s.call("GET", "/api/seller/listings");
  const mine = r.data.listings.find((l: any) => l.id === id);
  check("statistics count views, orders and units", mine.stats.views === viewsBefore + 1 && mine.stats.orders === 5 && mine.stats.units === 37, mine.stats);

  // Hiding and pausing
  const inShop = async () => (await new B().call("GET", `/api/products?ids=${id}`)).data.products?.length === 1;
  await s.call("PATCH", `/api/seller/listings/${id}/status`, { visible: false });
  check("hidden by the seller", !(await inShop()));
  await s.call("PATCH", `/api/seller/listings/${id}/status`, { visible: true });
  check("shown again without review", await inShop());
  await s.call("POST", "/api/seller/models", { model: "b2c", action: "deactivate" });
  check("switching the model off pauses its listings", !(await inShop()));
  await s.call("POST", "/api/seller/models", { model: "b2c", action: "activate" });
  check("switching it on brings them back", await inShop());
  await decideModel("b2b", "suspend", "Checking complaints");
  r = await place(12);
  check("admin suspends B2B: wholesale quantity refused, retail stays", r.status === 409 && (await inShop()), r);
  check("seller can't undo a suspension", (await s.call("POST", "/api/seller/models", { model: "b2b", action: "activate" })).status !== 200);
  await decideModel("b2b", "approve");
  r = await place(12);
  check("allowed again: wholesale works", r.status === 200, r);
  await s.call("POST", "/api/seller/business", { type: "retail", action: "deactivate" });
  check("switching a type off pauses its models", !(await inShop()));
  await s.call("POST", "/api/seller/business", { type: "retail", action: "activate" });
  check("and back on", await inShop());
  await a.call("PATCH", `/api/admin/products/${id}`, { status: "suspended", reviewNote: "Wrong photos" });
  check("suspended listing leaves the shop", !(await inShop()));
  check("seller can't edit or show a suspended listing", (await s.call("PATCH", `/api/seller/listings/${id}`, full)).status === 409 && (await s.call("PATCH", `/api/seller/listings/${id}/status`, { visible: true })).status !== 200);
  await a.call("PATCH", `/api/admin/products/${id}`, { status: "active" });
  r = await s.call("GET", `/api/seller/listings/${id}`);
  check("listing history kept", r.data.history?.length >= 5 && r.data.history.some((h: any) => h.action === "suspended" && h.note === "Wrong photos"), r);

  // CSV
  const csv = 'model,name,category,price,stock,description,sku,brand,condition,sale_price,min_qty,max_qty\r\nb2c,"Lamp, small",computers,"1,500",5,"Say ""hi""",E2E-2,Lumo,new,,,\r\nb2c,No price,computers,,5,,,,,,,\r\nb2c,Bad category,nothing,10,5,,,,,,,\r\nc2c,Wrong model,computers,10,5,,,,,,,\r\nb2c,Taken SKU,computers,10,5,,E2E-1,,,,,\r\n';
  const before = await prisma.product.count({ where: { sellerId } });
  r = await s.call("POST", "/api/seller/listings/import", { csv, check: true });
  check("CSV check: 1 good row, 4 explained", r.data.results?.filter((x: any) => x.ok).length === 1 && r.data.results.filter((x: any) => x.error).length === 4, r);
  check("checking saves nothing", (await prisma.product.count({ where: { sellerId } })) === before);
  await s.call("POST", "/api/seller/listings/import", { csv, check: false });
  const added = await prisma.product.findFirst({ where: { sellerId, sku: "E2E-2" } });
  check("CSV import saves the good row for review", added?.name === "Lamp, small" && added.pricePkr === 1500 && added.status === "pending" && added.description === 'Say "hi"', added);

  // Services
  await s.call("POST", "/api/seller/business", { type: "service", action: "add" });
  r = await s.call("POST", "/api/seller/business", { type: "service", action: "submit", profile: { services: "Repairs" } });
  check("another type needs its own documents", r.status === 400, r);
  r = await s.call("POST", "/api/seller/listings", listing({ kind: "service", name: "Lamp repair", categoryId: "services", stock: 0, details: { pricing: "hourly" } }));
  check("service listed without stock", r.data.listing?.status === "pending" && r.data.listing.kind === "service", r);

  // Removal of a type
  await s.call("POST", "/api/seller/business", { type: "retail", action: "request_removal" });
  check("admin removes the type on request", (await decide("retail", "remove")).status === 200);
  check("its listings leave the shop", !(await inShop()));
  check("its documents are gone", (await prisma.sellerDocument.count({ where: { userId: sellerId } })) === 0);
  await prisma.modelCommission.deleteMany();

  // A store from before this feature
  const demo = await prisma.user.findFirst({ where: { phone: "03001112233" } });
  if (demo) {
    await prisma.sellerType.deleteMany({ where: { userId: demo.id } });
    await prisma.sellerModel.deleteMany({ where: { userId: demo.id } });
    const live = await prisma.product.count({ where: { sellerId: demo.id, status: "active" } });
    const pid = (await prisma.product.findFirst({ where: { sellerId: demo.id, status: "active" } }))?.id;
    if (pid) await a.call("PATCH", `/api/admin/products/${pid}`, { status: "active" });
    check("older stores keep their listings on sale", (await prisma.product.count({ where: { sellerId: demo.id, status: "active" } })) === live, live);
  }
  console.log(`\n${pass}/${pass + fail} passed`);
  await prisma.$disconnect(); process.exit(fail ? 1 : 0);
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
