/* End-to-end check of seller orders, returns, wallet, reports, ranks, marketing, support and settings.
   Run against a local build started with SOLANGI_FORCE_DEMO_OTP=1 (code 123456):
   DATABASE_URL=file:... npx tsx scripts/check-seller-ops.ts http://localhost:3100
   It creates test users (phones 032155503xx) and orders, and changes settings — never point it at the live site. */
import { PrismaClient } from "@prisma/client";
const BASE = process.argv[2];
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE ?? "")) throw new Error("Only run this against a local build");
const prisma = new PrismaClient();
let pass = 0, fail = 0;
const check = (n: string, ok: boolean, x?: unknown) => { if (ok) pass++; else fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok ? "" : "  → " + JSON.stringify(x)?.slice(0, 500)}`); };
class B {
  cookie = "";
  async call(method: string, path: string, body?: unknown) {
    const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie: this.cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const kv = c.split(";")[0]; if (kv.startsWith("solangi_session=")) this.cookie = kv; }
    const t = await r.text(); let d: any = t; try { d = JSON.parse(t); } catch {}
    return { status: r.status, data: d };
  }
}
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PHONES = ["03215550301", "03215550302", "03215550303"];
const PASS = "Secret123";
const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

async function main() {
  const old = await prisma.user.findMany({ where: { phone: { in: PHONES } }, select: { id: true } });
  const ids = old.map((u) => u.id);
  await prisma.product.updateMany({ where: { sellerId: { in: ids } }, data: { status: "draft" } });
  for (const id of ids) {
    await prisma.user.update({ where: { id }, data: { phone: `old-${id}`, email: null } });
    await prisma.sellerStore.updateMany({ where: { userId: id }, data: { status: "suspended" } });
  }
  await prisma.coupon.deleteMany({ where: { code: { startsWith: "OPS" } } });
  await prisma.otpChallenge.deleteMany({ where: { phone: { in: PHONES } } });
  await prisma.siteSetting.update({
    where: { id: "solo" },
    data: { acceptHours: 24, returnWindowDays: 7, sellerMinWithdrawalPkr: 500, sellerMaxWithdrawalPkr: 0, sellerWithdrawalFeePkr: 0, sellerCostsPkr: 0, sellerRewardPct: 10, sellerFeatures: "coupons,campaigns,vacation,withdrawals" },
  });

  const admin = await prisma.user.findFirstOrThrow({ where: { role: "admin" } });
  const a = new B();
  let r = await a.call("POST", "/api/auth/admin-login", { login: admin.phone, password: "AdminPass1" });
  if (r.status !== 200) {
    await prisma.otpChallenge.deleteMany({ where: { phone: admin.phone } });
    await a.call("POST", "/api/auth/admin-reset", { action: "request", login: admin.phone });
    r = await a.call("POST", "/api/auth/admin-reset", { action: "confirm", login: admin.phone, code: "123456", password: "AdminPass1" });
  }
  check("admin signed in", r.status === 200, r);

  const signUp = async (phone: string, name: string) => {
    const b = new B();
    await b.call("POST", "/api/auth/register", { name, phone, email: `${phone}@example.test`, password: PASS });
    const x = await b.call("POST", "/api/auth/verify-otp", { phone, code: "123456", purpose: "register" });
    if (x.status !== 200) throw new Error(`sign-up failed: ${JSON.stringify(x.data)}`);
    return b;
  };
  const [s, s2, buyer] = [await signUp(PHONES[0], "Ops One"), await signUp(PHONES[1], "Ops Two"), await signUp(PHONES[2], "Ops Buyer")];
  const uid = async (p: string) => (await prisma.user.findUniqueOrThrow({ where: { phone: p } })).id;
  const [A, C] = [await uid(PHONES[0]), await uid(PHONES[1])];
  for (const [b, name, phone, id] of [[s, "Ops Lamps", PHONES[0], A], [s2, "Ops Books", PHONES[1], C]] as const) {
    await b.call("POST", "/api/seller/apply", { name, city: "Kashmore", phone, cnic: "43101-1234567-1", bio: "We sell good things here", primaryType: "retail" });
    const store = await prisma.sellerStore.findUniqueOrThrow({ where: { userId: id } });
    r = await a.call("PATCH", `/api/admin/sellers/${store.id}`, { action: "approve" });
    await prisma.sellerStore.update({ where: { userId: id }, data: { commissionPct: 10 } });
    if ((await b.call("GET", "/api/seller/orders")).status !== 200) await b.call("POST", "/api/auth/login", { login: phone, phone, password: PASS });
  }
  const make = async (b: B, name: string, pricePkr: number, stock = 1000) => {
    const x = await b.call("POST", "/api/seller/listings", { model: "b2c", kind: "product", name, categoryId: "computers", pricePkr, stock, description: "Test item" });
    if (!x.data.listing) throw new Error(JSON.stringify(x));
    await a.call("PATCH", `/api/admin/products/${x.data.listing.id}`, { status: "active" });
    return x.data.listing.id as string;
  };
  const [lamp, bulb, book] = [await make(s, "Ops Lamp", 1000), await make(s, "Ops Bulb", 200), await make(s2, "Ops Book", 500)];
  const stock = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;
  const place = async (lines: [string, number][], more: object = {}) =>
    buyer.call("POST", "/api/orders", { lines: lines.map(([productId, qty]) => ({ productId, qty })), customerName: "Ops Buyer", phone: PHONES[2], addressLabel: "House 9, Main Bazaar, Kashmore", ...more });
  const act = (b: B, id: string, action: string, more: object = {}) => b.call("PATCH", `/api/seller/orders/${id}`, { action, ...more });
  const mine = async (b: B, id: string) => (await b.call("GET", "/api/seller/orders")).data.orders?.find((o: any) => o.id === id);
  const wallet = async (b: B) => (await b.call("GET", "/api/seller/wallet")).data;
  /** Straight to delivered, `ago` days back. */
  const deliver = async (id: string, sellers: B[], ago = 0) => {
    for (const b of sellers) { await act(b, id, "accept"); await act(b, id, "pack"); await act(b, id, "ship", { courier: "TCS", trackingNumber: "T1" }); }
    const x = await a.call("PATCH", `/api/orders/${id}`, { status: "delivered" });
    if (ago) await prisma.order.update({ where: { publicId: id }, data: { deliveredAt: new Date(Date.now() - ago * 86_400_000) } });
    return x;
  };

  // ---- E: orders
  r = await place([[lamp, 2], [book, 1]], { note: "Ring the bell" });
  const o1 = r.data.order?.id;
  check("order with two sellers placed", r.status === 200 && r.data.order.totalPkr === 2500, r);
  let o = await mine(s, o1);
  check("seller sees only their part and the instructions", o?.totalPkr === 2000 && o.lines.length === 1 && o.netPkr === 1800 && o.customerNote === "Ring the bell", o);
  check("address and phone hidden before accepting", !o.address && !o.phone && Boolean(o.acceptBy), o);
  check("packing before accepting refused", (await act(s, o1, "pack")).status === 409);
  check("no documents before accepting", (await s.call("GET", `/api/seller/orders/${o1}/document?type=label`)).status !== 200);
  r = await buyer.call("GET", `/api/orders/${o1}`);
  check("customer can still cancel", r.data.order.canCancel === true && r.data.order.canAskCancel === false && r.data.events === undefined, r.data.order);
  r = await act(s, o1, "accept");
  o = await mine(s, o1);
  check("accepted: address appears", r.status === 200 && o.address.includes("Main Bazaar") && o.phone === PHONES[2] && o.acceptBy === null, r);
  check("the other seller still can't see it", !(await mine(s2, o1)).address);
  check("accepting twice refused", (await act(s, o1, "accept")).status === 409);
  r = await buyer.call("PATCH", `/api/orders/${o1}`, { status: "cancelled" });
  check("customer can't cancel alone any more", r.status === 409, r);
  check("asking to cancel needs a reason", (await buyer.call("PATCH", `/api/orders/${o1}`, { cancelRequest: "ask" })).status === 400);
  r = await buyer.call("PATCH", `/api/orders/${o1}`, { cancelRequest: "ask", note: "Bought it elsewhere" });
  check("customer asks to cancel", r.data.order?.cancelRequest === "requested", r);
  check("packing waits for the answer", (await act(s, o1, "pack")).status === 409);
  check("with two sellers only Solangi answers", (await act(s, o1, "cancel_accept")).status === 409);
  check("a seller can't use the admin's answer", (await s.call("PATCH", `/api/orders/${o1}`, { cancelRequest: "decline", note: "no" })).status === 404);
  r = await a.call("PATCH", `/api/orders/${o1}`, { cancelRequest: "decline", note: "Already packed" });
  check("admin keeps the order", r.data.order?.cancelRequest === "declined", r);
  for (const type of ["invoice", "slip", "label"]) {
    r = await s.call("GET", `/api/seller/orders/${o1}/document?type=${type}`);
    check(`${type} opens and shows only own items`, r.status === 200 && String(r.data).includes("Ops ") && !String(r.data).includes("Ops Book"), r.status);
  }
  const o1b = (await place([[bulb, 1]])).data.order.id;
  check("another seller can't open or change an order", (await s2.call("GET", `/api/seller/orders/${o1b}`)).status === 404 && [404, 409].includes((await act(s2, o1b, "accept")).status) && (await s2.call("GET", `/api/seller/orders/${o1b}/document?type=label`)).status === 404);
  check("a customer can't use seller orders", [401, 403].includes((await act(buyer, o1b, "accept")).status));
  r = await s.call("POST", "/api/seller/orders", { action: "accept", ids: [o1b, o1] });
  check("accepting several at once explains the one that failed", r.status === 200 && r.data.problems?.length === 1 && Boolean((await mine(s, o1b)).address), r);

  // part cancel
  const lampBefore = await stock(lamp), bulbBefore = await stock(bulb);
  const o2 = (await place([[lamp, 1], [bulb, 5]])).data.order.id;
  o = await mine(s, o2);
  const bulbLine = o.lines.find((l: any) => l.name === "Ops Bulb").id;
  check("declining needs a reason", (await act(s, o2, "reject", { lineIds: [bulbLine] })).status === 409);
  r = await act(s, o2, "reject", { lineIds: [bulbLine], note: "Out of bulbs" });
  let full = (await buyer.call("GET", `/api/orders/${o2}`)).data.order;
  check("one line declined: total falls, stock returns, order goes on", r.status === 200 && full.totalPkr === 1000 && full.status === "placed" && (await stock(bulb)) === bulbBefore && (await stock(lamp)) === lampBefore - 1, full);
  const twice = await Promise.all([act(s, o2, "reject", { note: "No stock left" }), act(s, o2, "reject", { note: "No stock left" })]);
  full = (await buyer.call("GET", `/api/orders/${o2}`)).data.order;
  check("declining the rest twice at once cancels and restocks once", twice.filter((x) => x.status === 200).length === 1 && full.status === "cancelled" && (await stock(lamp)) === lampBefore, [twice, full, await stock(lamp)]);

  // steps
  const o3 = (await place([[lamp, 1]])).data.order.id;
  await act(s, o3, "accept");
  check("hold needs a reason", (await act(s, o3, "hold")).status === 409);
  await act(s, o3, "hold", { note: "Waiting for stock" });
  check("can't pack while on hold", (await act(s, o3, "pack")).status === 409);
  await act(s, o3, "resume");
  r = await act(s, o3, "pack", { parcel: "1 box, 2 kg" });
  check("packed with parcel details", (await mine(s, o3)).parcel === "1 box, 2 kg" && (await mine(s, o3)).status === "packed", r);
  await act(s, o3, "ready");
  r = await act(s, o3, "ship", { courier: "TCS", trackingNumber: "TRK9" });
  check("shipped with tracking", (await mine(s, o3)).trackingNumber === "TRK9", r);
  await act(s, o3, "out_for_delivery");
  await act(s, o3, "failed", { note: "Nobody home" });
  await act(s, o3, "note", { note: "SECRET-NOTE" });
  check("shipped items can't be cancelled by the seller", (await act(s, o3, "reject", { note: "Changed my mind" })).status === 409);
  r = await s.call("GET", `/api/seller/orders/${o3}`);
  check("history keeps every step", ["placed", "accepted", "hold", "resumed", "packed", "ready", "shipped", "out_for_delivery", "failed", "note"].every((x) => r.data.events?.some((e: any) => e.action === x)), r.data.events?.map((e: any) => e.action));
  check("private note stays out of the customer's order", !JSON.stringify((await buyer.call("GET", `/api/orders/${o3}`)).data).includes("SECRET-NOTE") && !JSON.stringify((await buyer.call("GET", "/api/notifications")).data).includes("SECRET-NOTE"));
  check("admin sees the history", (await a.call("GET", `/api/orders/${o3}`)).data.events?.length >= 10);
  const o4 = (await place([[lamp, 1]])).data.order.id;
  await act(s, o4, "accept");
  await buyer.call("PATCH", `/api/orders/${o4}`, { cancelRequest: "ask", note: "Wrong item chosen" });
  r = await act(s, o4, "cancel_accept");
  check("seller agrees to cancel", (await buyer.call("GET", `/api/orders/${o4}`)).data.order.status === "cancelled", r);

  // ---- G/F: money and returns
  await act(s, o1, "pack"); await act(s, o1, "ship", { courier: "TCS", trackingNumber: "T1" });
  r = await deliver(o1, [s2]);
  check("order delivered", r.data.order?.status === "delivered", r);
  let w = await wallet(s);
  check("money is held until returns close", w.balance.heldPkr === 1800 && w.balance.availablePkr === 0, w.balance);
  r = await buyer.call("POST", "/api/returns", { order: o1, reason: "damaged", wants: "replacement", details: "The lamp came broken" });
  check("return asked for", r.status === 201 || r.status === 200, r);
  r = await s.call("GET", "/api/seller/returns");
  const ret = r.data.returns?.[0];
  check("seller sees it without the customer's contact", ret?.order === o1 && ret.valuePkr === 2000 && ret.wants === "replacement" && !JSON.stringify(r.data).includes(PHONES[2]), r);
  check("dispute needs a message", (await s.call("PATCH", `/api/seller/returns/${ret.id}`, { action: "answer", answer: "dispute", message: "" })).status >= 400);
  r = await s.call("PATCH", `/api/seller/returns/${ret.id}`, { action: "answer", answer: "dispute", message: "It was fine when packed", imageDataUrl: PNG });
  check("seller disputes with a photo", r.status === 200, r);
  check("can't record it back before a decision", (await s.call("PATCH", `/api/seller/returns/${ret.id}`, { action: "received", condition: "resellable" })).status === 409);
  const stranger = new B();
  check("a visitor can't answer", (await stranger.call("PATCH", `/api/seller/returns/${ret.id}`, { action: "answer", answer: "accept" })).status === 401);
  r = await a.call("GET", "/api/admin/returns");
  check("admin sees the seller's side", r.data.returns.find((x: any) => x.id === ret.id)?.responses.some((x: any) => x.answer === "dispute" && x.imageUrl), r.data.returns?.[0]);
  await a.call("PATCH", `/api/admin/returns/${ret.id}`, { action: "approve", refundPkr: 250, note: "Part refund" });
  await a.call("PATCH", `/api/admin/returns/${ret.id}`, { action: "refunded", method: "wallet" });
  const [w1, w2] = [await wallet(s), await wallet(s2)];
  check("a part refund is shared by size, less commission: 180 and 45", w1.sales.find((x: any) => x.order === o1)?.refundPkr === 180 && w2.sales.find((x: any) => x.order === o1)?.refundPkr === 45, [w1.sales, w2.sales]);
  check("each seller keeps 90% of their sale", w1.balance.netPkr === 1620 && w2.balance.netPkr === 405, [w1.balance, w2.balance]);
  const before = await stock(lamp);
  r = await s.call("PATCH", `/api/seller/returns/${ret.id}`, { action: "received", condition: "resellable" });
  check("returned item goes back to stock once", r.status === 200 && (await stock(lamp)) === before + 2 && (await s.call("PATCH", `/api/seller/returns/${ret.id}`, { action: "received", condition: "resellable" })).status === 409 && (await stock(lamp)) === before + 2, r);

  const o5 = (await place([[lamp, 5]])).data.order.id;
  await deliver(o5, [s], 10);
  w = await wallet(s);
  check("available after the return time, or once the return is decided", w.balance.availablePkr === 1620 + 4500, w.balance);
  const acc = { method: "jazzcash", accountTitle: "Ops One", accountNumber: "03215550301", bankName: "" };
  check("adding an account needs the password", (await s.call("POST", "/api/seller/payout-accounts", { ...acc, password: "wrong" })).status >= 400);
  r = await s.call("POST", "/api/seller/payout-accounts", { ...acc, password: PASS });
  w = await wallet(s);
  const accId = w.accounts?.[0]?.id;
  check("account added, waiting, number masked", w.accounts?.[0]?.status === "pending" && !w.accounts[0].accountNumber.includes("0321555"), r);
  check("can't withdraw to it yet", (await s.call("POST", "/api/seller/payouts", { accountId: accId, amountPkr: 1000 })).status >= 400);
  check("seller can't approve their own account", (await s.call("PATCH", `/api/admin/payout-accounts/${accId}`, { action: "verify" })).status === 403);
  check("admin approves it", (await a.call("PATCH", `/api/admin/payout-accounts/${accId}`, { action: "verify" })).status === 200);
  check("another seller can't use it", (await s2.call("POST", "/api/seller/payouts", { accountId: accId, amountPkr: 500 })).status >= 400);
  check("more than the balance refused", (await s.call("POST", "/api/seller/payouts", { accountId: accId, amountPkr: 6121 })).status >= 400);
  check("less than the minimum refused", (await s.call("POST", "/api/seller/payouts", { accountId: accId, amountPkr: 499 })).status >= 400);
  const race = await Promise.all([1, 2, 3].map(() => s.call("POST", "/api/seller/payouts", { accountId: accId, amountPkr: 2000 })));
  check("three requests at once give one withdrawal", race.filter((x) => x.status < 300).length === 1, race.map((x) => [x.status, x.data]));
  w = await wallet(s);
  const pay = w.payouts[0];
  check("money is set aside straight away", w.balance.availablePkr === 4120 && w.balance.pendingPayoutPkr === 2000 && /^SW-\d+/.test(pay.ref), w.balance);
  const move = (action: string, more: object = {}) => a.call("PATCH", `/api/admin/payouts/${pay.id}`, { action, ...more });
  check("no receipt before it's paid", (await s.call("GET", `/api/seller/payouts/${pay.id}/receipt`)).status !== 200);
  await move("review"); await move("approve"); await move("process");
  check("paid needs a reference", (await move("paid")).status === 400);
  check("marked paid", (await move("paid", { paidRef: "JC-778" })).status === 200 && (await move("paid", { paidRef: "JC-778" })).status === 409);
  r = await s.call("GET", `/api/seller/payouts/${pay.id}/receipt`);
  check("receipt shows the reference", r.status === 200 && String(r.data).includes("JC-778"), r.status);
  check("another seller can't open the receipt", (await s2.call("GET", `/api/seller/payouts/${pay.id}/receipt`)).status === 404);
  await move("reverse", { reason: "Wrong number" });
  w = await wallet(s);
  check("money that came back is in the balance again", w.balance.availablePkr === 6120 && w.balance.paidPkr === 0, w.balance);
  const last = w.ledger[0];
  check("last balance in the list matches what is available plus held", last?.balancePkr === w.balance.availablePkr + w.balance.heldPkr, [last, w.balance]);
  r = await s.call("GET", "/api/seller/wallet/statement?format=csv");
  check("statement downloads", r.status === 200 && String(r.data).includes(o5), r.status);

  // ---- J: coupons and campaigns
  const coupon = { code: "OPS10", kind: "percent", value: 10, minOrderPkr: 0, maxDiscountPkr: null, usageLimit: null, perUserLimit: 5, startsAt: null, expiresAt: days(5), showToCustomers: true };
  r = await s.call("POST", "/api/seller/coupons", coupon);
  check("seller makes a coupon", r.status === 201, r);
  check("a code can't be used twice", (await s2.call("POST", "/api/seller/coupons", coupon)).status === 409);
  check("customers see whose coupon it is", (await buyer.call("GET", "/api/coupons")).data.coupons?.find((c: any) => c.code === "OPS10")?.store === "Ops Lamps");
  check("it does nothing for another seller's product", (await buyer.call("POST", "/api/coupons/check", { code: "OPS10", lines: [{ productId: book, qty: 1 }] })).status >= 400);
  r = await place([[lamp, 1], [book, 1]], { couponCode: "OPS10" });
  const o6 = r.data.order?.id;
  check("coupon takes 10% off that seller's part only", r.data.order?.discountPkr === 100 && r.data.order.totalPkr === 1400, r);
  check("the seller pays for it, before commission", (await mine(s, o6))?.netPkr === 810 && (await mine(s2, o6))?.netPkr === 450, await mine(s, o6));
  const c = r.data.order && (await prisma.coupon.findUniqueOrThrow({ where: { code: "OPS10" } }));
  await a.call("PATCH", "/api/admin/marketing", { what: "coupon", id: c!.id, action: "suspend", note: "Checking" });
  check("a stopped coupon doesn't work", (await buyer.call("POST", "/api/coupons/check", { code: "OPS10", lines: [{ productId: lamp, qty: 1 }] })).status >= 400);
  check("the seller can't switch it back on", (await s.call("PATCH", `/api/seller/coupons/${c!.id}`, { active: true })).status >= 400 || (await buyer.call("POST", "/api/coupons/check", { code: "OPS10", lines: [{ productId: lamp, qty: 1 }] })).status >= 400);

  const price = async (id: string) => (await new B().call("GET", `/api/products?ids=${id}`)).data.products?.[0]?.pricePkr;
  check("a flash sale can't run for a week", (await s.call("POST", "/api/seller/campaigns", { kind: "flash", name: "Too long", percent: 20, productIds: [bulb], startsAt: days(0), endsAt: days(7) })).status === 400);
  check("someone else's product refused", (await s.call("POST", "/api/seller/campaigns", { kind: "flash", name: "Not mine", percent: 20, productIds: [book], startsAt: days(0), endsAt: days(1) })).status === 400);
  r = await s.call("POST", "/api/seller/campaigns", { kind: "flash", name: "Ops Flash", percent: 20, productIds: [bulb], startsAt: days(0), endsAt: days(1), unitLimit: 3 });
  const camp = r.data.campaign?.id;
  check("flash sale lowers the price at once", r.status === 201 && (await price(bulb)) === 160, r);
  check("one sale per product", (await s.call("POST", "/api/seller/campaigns", { kind: "discount", name: "Second", percent: 10, productIds: [bulb], startsAt: days(0), endsAt: days(1) })).status === 409);
  r = await new B().call("GET", `/api/products/${bulb}/seller`);
  check("product page gets the countdown, no phone", Boolean(r.data.saleEndsAt) && r.data.seller.phone === null, r);
  await new B().call("POST", `/api/campaigns/${camp}/click`);
  const flash = await Promise.all([place([[bulb, 2]]), place([[bulb, 2]])]);
  const units = await prisma.orderItem.aggregate({ where: { campaignId: camp, itemStatus: { not: "cancelled" } }, _sum: { qty: true } });
  check("two buyers can't pass the unit limit together", (units._sum.qty ?? 0) <= 3 && flash.some((x) => x.status === 200), [units, flash.map((x) => [x.status, x.data.error])]);
  r = await s.call("GET", "/api/seller/campaigns");
  const cr = r.data.campaigns?.find((x: any) => x.id === camp);
  check("results count visits, orders and sales", cr?.clicks === 1 && cr.orders >= 1 && cr.salesPkr === cr.units * 160, cr);
  await s.call("DELETE", `/api/seller/campaigns/${camp}`);
  check("ending it brings the price back", (await price(bulb)) === 200);
  r = await s.call("POST", "/api/seller/campaigns", { kind: "banner", name: "Ops Banner", productIds: [lamp], startsAt: days(0), endsAt: days(3), bannerDataUrl: PNG });
  const ban = r.data.campaign;
  check("banner waits for approval", ban?.status === "pending" && ban.bannerUrl, r);
  check("not on the home page yet", !String((await new B().call("GET", "/en")).data).includes(`c=${ban.id}`));
  check("another seller can't end it", (await s2.call("DELETE", `/api/seller/campaigns/${ban.id}`)).status === 404);
  await a.call("PATCH", "/api/admin/marketing", { what: "campaign", id: ban.id, action: "approve" });
  let home = String((await new B().call("GET", "/en")).data);
  if (!home.includes(`c=${ban.id}`)) { await new Promise((x) => setTimeout(x, 1500)); home = String((await new B().call("GET", "/en")).data); }
  check("approved banner is on the home page", home.includes(`c=${ban.id}`));
  await a.call("PATCH", "/api/admin/marketing", { what: "campaign", id: ban.id, action: "suspend", note: "Blurry" });

  // ---- H: reports
  r = await s.call("GET", "/api/seller/reports");
  const rep = r.data.report;
  const sold = (await s.call("GET", "/api/seller/orders")).data.orders.filter((x: any) => x.status !== "cancelled");
  check("report totals equal the orders", rep?.summary.salesPkr === sold.reduce((n: number, x: any) => n + x.totalPkr - x.offPkr, 0) && rep.series.reduce((n: number, x: any) => n + x.salesPkr, 0) === rep.summary.salesPkr, [rep?.summary, sold.reduce((n: number, x: any) => n + x.totalPkr - x.offPkr, 0)]);
  check("no other seller's product in it", !JSON.stringify(rep).includes("Ops Book"));
  r = await s.call("GET", `/api/seller/reports?product=${bulb}`);
  check("filter by product", r.data.report?.products.length === 1 && r.data.report.products[0].name === "Ops Bulb", r.data.report?.products);
  for (const what of ["orders", "products", "categories", "periods"]) {
    r = await s.call("GET", `/api/seller/reports/export?format=csv&what=${what}`);
    check(`${what} CSV downloads`, r.status === 200 && String(r.data).includes(","), r.status);
  }
  check("printable report", (await s.call("GET", "/api/seller/reports/export")).status === 200);

  // ---- I: ranks
  r = await s.call("GET", "/api/seller/rank");
  check("counted sales leave out undelivered orders and refunds", r.data.rank === 0 && r.data.salesPkr === 6800, r.data);
  const big = (await place([[lamp, 200]])).data.order.id;
  await deliver(big, [s], 10);
  const ranks = await Promise.all([s.call("GET", "/api/seller/rank"), s.call("GET", "/api/seller/rank")]);
  r = await s.call("GET", "/api/seller/rank");
  check("Rs 206,800 reaches level 2, each reward once", r.data.rank === 2 && r.data.grants.length === 2 && ranks.every((x) => x.status === 200), r.data);
  check("no certificate before approval", (await s.call("GET", "/api/seller/rank/1/certificate")).status !== 200);
  r = await a.call("GET", "/api/admin/seller-ranks");
  const grants = r.data.grants.filter((g: any) => g.store === "Ops Lamps" && g.status === "pending");
  const [g1, g2] = [grants.find((g: any) => g.level === 1), grants.find((g: any) => g.level === 2)];
  check("admin sees both and the budget", g1 && g2?.amountPkr === 1000 && r.data.budget.leftPkr > 1000, r.data.budget);
  r = await a.call("PATCH", "/api/admin/seller-ranks", { action: "approve", id: g2.id, giftCostPkr: 9_000_000 });
  check("a reward over the budget waits", r.status === 409, r);
  const was = (await wallet(s)).balance.availablePkr;
  const twiceOk = await Promise.all([1, 2].map(() => a.call("PATCH", "/api/admin/seller-ranks", { action: "approve", id: g2.id, giftCostPkr: 100 })));
  check("approved twice at once pays once", twiceOk.filter((x) => x.status === 200).length === 1 && (await wallet(s)).balance.availablePkr === was + 1000, twiceOk);
  await a.call("PATCH", "/api/admin/seller-ranks", { action: "approve", id: g1.id });
  check("certificate opens", (await s.call("GET", "/api/seller/rank/1/certificate")).status === 200);
  check("seller can't approve rewards", (await s.call("PATCH", "/api/admin/seller-ranks", { action: "approve", id: g1.id })).status === 403);
  check("product page shows the rank", Boolean((await new B().call("GET", `/api/products/${lamp}/seller`)).data.seller.rank));

  // ---- K/L: support, messages, settings
  r = await s.call("POST", "/api/support", { subject: "Money question", category: "withdrawal", priority: "high", body: "When is it paid out?", imageDataUrl: PNG });
  const tk = r.data.ticket?.id;
  check("seller request with priority and picture", r.data.ticket?.priority === "high" && r.data.ticket.messages?.[0]?.attachmentUrl, r);
  check("another seller can't read it", (await s2.call("GET", `/api/support/${tk}`)).status === 404);
  check("the seller can't assign it", (await s.call("PATCH", `/api/support/${tk}`, { assigneeId: admin.id })).status === 403);
  await a.call("PATCH", `/api/support/${tk}`, { assigneeId: admin.id, status: "in_progress" });
  await a.call("POST", `/api/support/${tk}/messages`, { body: "Within two days" });
  r = await a.call("PATCH", `/api/support/${tk}`, { status: "resolved" });
  check("admin assigns, answers and solves it", r.data.ticket?.assigneeId === admin.id && r.data.ticket.firstReplyAt && r.data.ticket.resolvedAt, r);

  r = await a.call("POST", "/api/admin/announcements", { title: "Eid hours", body: "We close at 5 pm", sellerId: A });
  check("message to one seller", r.status === 201 && r.data.recipients === 1, r);
  const feed = async (b: B, q = "") => (await b.call("GET", `/api/notifications${q}`)).data.notifications ?? [];
  const n = (await feed(s)).find((x: any) => x.type === "announcement");
  check("it reaches that seller only", Boolean(n) && !(await feed(s2)).some((x: any) => x.type === "announcement"));
  await s2.call("DELETE", "/api/notifications", { ids: [n.id] });
  check("someone else can't delete it", (await feed(s)).some((x: any) => x.id === n.id));
  await s.call("DELETE", "/api/notifications", { ids: [n.id] });
  check("the seller can", !(await feed(s)).some((x: any) => x.id === n.id));

  r = await s.call("PUT", "/api/seller/settings", { vacation: true, vacationNote: "Closed for Eid", vacationUntil: days(3) });
  check("vacation on", r.data.settings?.vacation === true, r);
  r = await place([[lamp, 1]]);
  check("no orders while away", r.status === 409, r);
  check("product page says so", (await new B().call("GET", `/api/products/${lamp}/seller`)).data.seller.away?.note === "Closed for Eid");
  await s.call("PUT", "/api/seller/settings", { vacation: false, showPhone: true });
  check("back again, phone shown because the seller chose to", (await place([[lamp, 1]])).status === 200 && (await new B().call("GET", `/api/products/${lamp}/seller`)).data.seller.phone === PHONES[0]);
  r = await s.call("GET", "/api/seller/data");
  check("data copy has no password", r.status === 200 && !/passwordHash|\$2[aby]\$/.test(JSON.stringify(r.data)), r.status);
  await a.call("PATCH", "/api/admin/settings", { sellerFeatures: ["vacation"] });
  check("switched-off tools refuse", (await s.call("POST", "/api/seller/coupons", { ...coupon, code: "OPSOFF" })).status === 409 && (await s.call("POST", "/api/seller/payouts", { accountId: accId, amountPkr: 1000 })).status >= 400);
  await a.call("PATCH", "/api/admin/settings", { sellerFeatures: ["coupons", "campaigns", "vacation", "withdrawals"] });

  console.log(`\n${pass}/${pass + fail} passed`);
  await prisma.$disconnect(); process.exit(fail ? 1 : 0);
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
