/* End-to-end check of profile details, address types, ranks that restart from zero, membership and offers.
   Run against a local build started with SOLANGI_FORCE_DEMO_OTP=1 (code 123456):
   DATABASE_URL=file:... npx tsx scripts/check-member.ts http://localhost:3100
   It creates test users (phones 032155504xx) and changes ranks — never point it at the live site. */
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
    return { status: r.status, data: d, type: r.headers.get("content-type") ?? "" };
  }
}
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PHONES = ["03215550401", "03215550402"];

async function main() {
  for (const u of await prisma.user.findMany({ where: { phone: { in: PHONES } }, select: { id: true } })) {
    await prisma.user.update({ where: { id: u.id }, data: { phone: `old-${u.id}`, email: null, status: "suspended" } });
  }
  await prisma.otpChallenge.deleteMany({ where: { phone: { in: PHONES } } });
  const saved = await prisma.rankLevel.findMany({ orderBy: { level: "asc" } });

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
    await b.call("POST", "/api/auth/register", { name, phone, email: `${phone}@example.test`, password: "Secret123" });
    const x = await b.call("POST", "/api/auth/verify-otp", { phone, code: "123456", purpose: "register" });
    if (x.status !== 200) throw new Error(`sign-up failed: ${JSON.stringify(x.data)}`);
    return b;
  };
  const c = await signUp(PHONES[0], "Member One"), d = await signUp(PHONES[1], "Member Two");
  const me = await prisma.user.findUniqueOrThrow({ where: { phone: PHONES[0] } });
  const other = await prisma.user.findUniqueOrThrow({ where: { phone: PHONES[1] } });

  // Profile
  r = await c.call("GET", "/api/account/profile");
  const acc = r.data.profile?.accountId;
  check("account ID shown", /^SC-[A-Z0-9]{8}$/.test(acc), r);
  const save = (x: object) => c.call("PATCH", "/api/account/profile", { name: "Member One", ...x });
  r = await save({ occupation: "Teacher", gender: "female", birthDate: "1990-02-28", cnic: "4310112345671" });
  const p = (await c.call("GET", "/api/account/profile")).data.profile;
  check("details saved, CNIC written the usual way", r.status === 200 && p.occupation === "Teacher" && p.gender === "female" && p.birthDate === "1990-02-28" && p.cnic === "43101-1234567-1", p);
  check("a day that doesn't exist refused", (await save({ birthDate: "1990-02-30" })).status === 400);
  check("a birthday in the future refused", (await save({ birthDate: "2999-01-01" })).status === 400);
  check("a short CNIC refused", (await save({ cnic: "12345" })).status === 400);
  await save({});
  check("saving only the name keeps the rest", (await c.call("GET", "/api/account/profile")).data.profile.cnic === "43101-1234567-1");
  await save({ occupation: "" });
  check("an emptied field is cleared", (await c.call("GET", "/api/account/profile")).data.profile.occupation === "");
  check("visitors get nothing", (await new B().call("GET", "/api/account/profile")).status === 401 && (await new B().call("GET", "/api/account/avatar")).status === 401);

  // Photo
  check("no photo at first", (await c.call("GET", "/api/account/avatar")).status === 404);
  check("a file that isn't a picture refused", (await c.call("PUT", "/api/account/avatar", { imageDataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" })).status === 400);
  r = await c.call("PUT", "/api/account/avatar", { imageDataUrl: PNG });
  check("photo saved and served", r.data.avatarAt > 0 && (await c.call("GET", "/api/account/avatar")).type === "image/png", r);
  check("the account carries it", (await c.call("GET", "/api/auth/me")).data.user.avatarAt === r.data.avatarAt);
  check("another customer can't open it, admin can", (await d.call("GET", `/api/account/avatar?user=${me.id}`)).status === 404 && (await a.call("GET", `/api/account/avatar?user=${me.id}`)).status === 200);
  r = await a.call("GET", `/api/admin/users?q=${acc}`);
  check("admin finds the customer by account ID", r.data.users?.length === 1 && r.data.users[0].id === me.id, r);
  r = await a.call("GET", `/api/admin/users/${me.id}`);
  check("admin sees details with the CNIC hidden", r.data.user.accountId === acc && r.data.user.gender === "female" && !JSON.stringify(r.data).includes("1234567"), r.data.user?.cnic);
  await c.call("DELETE", "/api/account/avatar");
  check("photo removed", (await c.call("GET", "/api/account/avatar")).status === 404);

  // Addresses and billing
  const addr = { label: "Shop", fullName: "Member One", phone: PHONES[0], line1: "House 1, Main Road", city: "Kandhkot", district: "Kashmore", province: "Sindh", postalCode: "79160", type: "office" };
  r = await c.call("POST", "/api/account/addresses", addr);
  const id = r.data.address?.id;
  check("address with type, district and postal code", r.data.address?.type === "office" && r.data.address.district === "Kashmore" && r.data.address.postalCode === "79160", r);
  check("a wrong postal code explained", (await c.call("POST", "/api/account/addresses", { ...addr, postalCode: "12" })).data.error?.includes("5 digits"));
  check("an unknown type refused", (await c.call("POST", "/api/account/addresses", { ...addr, type: "moon" })).status === 400);
  const { district: _d, postalCode: _p, type: _t, ...plain } = addr;
  r = await c.call("POST", "/api/account/addresses", { ...plain, id });
  check("an older page doesn't wipe the new fields", r.data.address?.district === "Kashmore" && r.data.address.type === "office", r);
  check("another customer can't change it", (await d.call("POST", "/api/account/addresses", { ...addr, id })).status === 403);
  const product = await prisma.product.findFirstOrThrow({ where: { sellerId: null, status: "active", stock: { gt: 50 }, pricePkr: { gt: 1000 } } });
  const place = (more: object = {}) => c.call("POST", "/api/orders", { lines: [{ productId: product.id, qty: Math.max(1, product.minQty ?? 1) }], customerName: "Member One", phone: PHONES[0], addressLabel: "Shop: Member One, House 1, District Kashmore, Kandhkot, Sindh 79160", ...more });
  r = await place({ billingLabel: "Member One, Office 5, Sukkur, Sindh" });
  const o1 = r.data.order?.id;
  check("order keeps the billing address", r.data.order?.billingLabel === "Member One, Office 5, Sukkur, Sindh", r);
  check("without one it stays empty", (await place()).data.order?.billingLabel === "");
  check("a billing address that is too long is explained", (await place({ billingLabel: "x".repeat(200) })).status === 400);

  // Ranks: 1000, 3000, 2000 coins; the count starts again each time.
  const ranks = saved.map((l) => ({ level: l.level, name: l.name, nameUr: l.nameUr, coinsRequired: [1000, 3000, 2000, 5000, 6000][l.level - 1], rewardPkr: l.level === 2 ? 0 : 100, giftReward: "", perks: "", active: l.level !== 3 }));
  try {
    // A customer from before the change: rank 1 reached at the old target, 1,500 coins past it.
    const oldTarget = saved[0].coinsRequired;
    await prisma.user.update({ where: { id: other.id }, data: { coinsEarnedTotal: oldTarget + 1500, coinBalance: 200, rankLevel: 1, rankStartCoins: null } });
    r = await d.call("GET", "/api/rewards");
    check("an existing member starts from their old target", r.data.rankCoins === 1500 && r.data.nextRank.level === 2, r.data);
    r = await a.call("PATCH", "/api/admin/rewards", { ranks });
    check("a later rank may need fewer coins", r.status === 200, r);
    check("editing targets doesn't move existing members", (await d.call("GET", "/api/rewards")).data.rankCoins === 1500);

    const give = (n: number) => a.call("POST", `/api/admin/rewards/members/${me.id}`, { amount: n, note: "Test coins" });
    const mine = async () => (await c.call("GET", "/api/rewards")).data;
    await give(900);
    let m = await mine();
    check("counting toward rank 1", m.rankLevel === 0 && m.rankCoins === 900 && m.nextRank.remaining === 100, m);
    r = await give(300);
    m = await mine();
    check("rank 1 reached, count restarts with the 200 extra", r.data.rankUps.length === 1 && m.rankLevel === 1 && m.rankCoins === 200 && m.nextRank.remaining === 2800, m);
    check("total and spendable coins stay", m.coinsEarnedTotal === 1200 && m.coinBalance === 1200, m);
    await give(2700);
    m = await mine();
    check("3,900 in total is not enough for rank 2 (it was before)", m.rankLevel === 1 && m.nextRank.remaining === 100, m);
    await give(-500);
    m = await mine();
    check("coins taken back must be earned again", m.rankLevel === 1 && m.nextRank.remaining === 600, m);
    const both = await Promise.all([give(700), give(700)]);
    m = await mine();
    check("two at the same moment give rank 2 once", m.rankLevel === 2 && m.rewards.filter((g: any) => g.level === 2).length === 1 && m.rankCoins === 800, [m.rankLevel, m.rankCoins, both]);
    check("a switched-off rank is skipped as the next target", m.nextRank.level === 4 && !m.ranks.some((x: any) => x.level === 3), m.nextRank);
    r = await give(20_000);
    m = await mine();
    check("a big amount climbs step by step to the top", r.data.rankUps.length === 2 && m.rankLevel === 5 && m.nextRank === null, m);

    // Certificates
    check("certificate waits for approval", (await c.call("GET", "/api/rewards/1/certificate")).status === 409);
    r = await c.call("GET", "/api/rewards/2/certificate");
    check("a rank without a reward has its certificate at once", r.status === 200 && String(r.data).includes("Member One"), r.status);
    const g1 = m.rewards.find((g: any) => g.level === 1);
    r = await a.call("PATCH", `/api/admin/rewards/grants/${g1.id}`, { action: "approve" });
    check("after approval it opens", (await c.call("GET", "/api/rewards/1/certificate")).status === 200, r);
    check("not for a rank never reached", (await d.call("GET", "/api/rewards/4/certificate")).status === 404);
    r = await a.call("GET", `/api/admin/rewards/members/${me.id}`);
    check("admin sees the count", typeof r.data.user.rankCoins === "number", r.data.user);
  } finally {
    for (const l of saved) await prisma.rankLevel.update({ where: { level: l.level }, data: l });
  }

  // Notifications and offers
  await a.call("PATCH", `/api/orders/${o1}`, { status: "packed" });
  await d.call("PATCH", "/api/account/settings", { emailOffers: true });
  check("only admins send offers", (await c.call("POST", "/api/admin/announcements", { title: "Free!", body: "Hello there", audience: "customers" })).status === 403);
  check("an outside link refused", (await a.call("POST", "/api/admin/announcements", { title: "Sale", body: "Hello there", audience: "customers", link: "https://evil.test" })).status === 400);
  r = await a.call("POST", "/api/admin/announcements", { title: "Eid sale", body: "20% off today", audience: "customers", link: "/account/coupons" });
  check("offer sent to every customer, emailed to those who agreed", r.status === 201 && r.data.recipients >= 2 && r.data.emails >= 1 && r.data.emails < r.data.recipients, r);
  const tab = async (g: string) => (await c.call("GET", `/api/notifications?group=${g}`)).data.notifications as any[];
  const [offers, orders, rank, all] = [await tab("offers"), await tab("orders"), await tab("rank"), await tab("")];
  check("Offers tab", offers.length === 1 && offers[0].data.title === "Eid sale" && offers[0].link === "/account/coupons", offers);
  check("Orders tab", orders.length >= 3 && orders.every((n) => n.type.startsWith("order")), orders.map((n) => n.type));
  check("Rank tab", rank.length >= 4 && rank.every((n) => ["rank_up", "reward_update"].includes(n.type)), rank.map((n) => n.type));
  check("All shows everything", all.length >= offers.length + orders.length + rank.length);
  check("an unknown tab name is ignored", (await tab("toString")).length === all.length);
  check("sellers and admins didn't get it", (await prisma.notification.count({ where: { type: "promotion", user: { role: { not: "customer" } } } })) === 0);

  // Deleting the account removes all of it
  await c.call("PUT", "/api/account/avatar", { imageDataUrl: PNG });
  await prisma.order.updateMany({ where: { userId: me.id }, data: { status: "delivered" } });
  await prisma.user.update({ where: { id: me.id }, data: { walletBalancePkr: 0 } });
  r = await c.call("POST", "/api/account/delete", { confirm: "DELETE" });
  const gone = await prisma.user.findUniqueOrThrow({ where: { id: me.id }, include: { avatar: true, orders: true } });
  check("deleting removes photo, CNIC, birthday and billing address", r.status === 200 && !gone.avatar && !gone.cnic && !gone.birthDate && !gone.gender && gone.orders.every((o) => o.billingLabel === ""), r);

  console.log(`\n${pass}/${pass + fail} passed`);
  await prisma.$disconnect(); process.exit(fail ? 1 : 0);
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
