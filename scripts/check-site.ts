/* End-to-end check of the footer, newsletter, Board & team section, reviews on the homepage and uploaded
   photos. Run against a local build started with SOLANGI_FORCE_DEMO_OTP=1 (code 123456):
   DATABASE_URL=file:... npx tsx scripts/check-site.ts http://localhost:3100
   It deletes all newsletter subscribers and team members — never point it at the live site. */
import { PrismaClient } from "@prisma/client";
const BASE = process.argv[2];
const prisma = new PrismaClient();
let cookie = "";
let pass = 0, fail = 0;
const check = (n: string, ok: boolean, x?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok ? "" : "  → " + JSON.stringify(x)}`); };
async function call(method: string, path: string, body?: unknown) {
  const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const c of r.headers.getSetCookie()) { const kv = c.split(";")[0]; if (kv.startsWith("solangi_session=")) cookie = kv; }
  const text = await r.text();
  let data: any = text; try { data = JSON.parse(text); } catch {}
  return { status: r.status, data, headers: r.headers };
}
async function home() { return (await (await fetch(BASE + "/en")).text()); }
async function main() {
  await prisma.newsletterSubscriber.deleteMany({}); await prisma.teamMember.deleteMany({});
  let h = await home();
  check("no made-up reviews on the homepage", !h.includes("Clean shopping experience") && h.includes("No customer reviews yet"));
  check("board section hidden while empty", !h.includes("Board of Directors &amp; Management"));
  check("footer: founder & CEO, address, helpline", h.includes("Founder &amp; CEO: IMDAD ALI SOLANGI") && h.includes("Eid Gah Muhallah Kashmore") && h.includes("tel:+923342266200"));
  check("footer: our services", h.includes("Our Services") && h.includes("Online Training") && h.includes("Network Marketing") && h.includes("As an Investor"));
  check("footer: subscribe now", h.includes("Subscribe Now"));
  const visible = h.replace(/<script[\s\S]*?<\/script>/g, "");
  check("footer: only cash on delivery", visible.includes("Cash on delivery") && !/JazzCash|Easypaisa/.test(visible));

  let r = await call("POST", "/api/newsletter", { email: "not-an-email" });
  check("newsletter rejects bad email", r.status === 400, r);
  r = await call("POST", "/api/newsletter", { email: " Fan@Example.TEST ", locale: "ur" });
  check("newsletter subscribe", r.status === 200, r);
  r = await call("POST", "/api/newsletter", { email: "fan@example.test" });
  check("subscribing twice is fine", r.status === 200 && (await prisma.newsletterSubscriber.count()) === 1, r);
  r = await call("GET", "/api/admin/newsletter");
  check("newsletter list needs admin", r.status === 401 || r.status === 403, r.status);
  r = await call("POST", "/api/admin/team", { name: "X", title: "Y", grp: "board" });
  check("team edit needs admin", r.status === 401 || r.status === 403, r.status);

  const admin = await prisma.user.findFirstOrThrow({ where: { role: "admin" } });
  await call("POST", "/api/auth/admin-reset", { action: "request", login: admin.phone });
  r = await call("POST", "/api/auth/admin-reset", { action: "confirm", login: admin.phone, code: "123456", password: "AdminPass1" });
  check("admin signed in", r.status === 200, r);

  r = await call("GET", "/api/admin/newsletter");
  check("admin sees subscriber, email lower-cased", r.data.subscribers?.[0]?.email === "fan@example.test" && r.data.subscribers[0].locale === "ur", r.data);
  const sid = r.data.subscribers[0].id;
  r = await call("GET", "/api/admin/newsletter?format=csv");
  check("CSV download", r.status === 200 && String(r.headers.get("content-type")).includes("text/csv") && r.data.includes("fan@example.test,ur,"), r.data);
  r = await call("PATCH", "/api/admin/newsletter", { id: sid, subscribed: false });
  check("admin removes subscriber", r.status === 200 && (await prisma.newsletterSubscriber.findFirstOrThrow()).unsubscribedAt !== null);
  await call("POST", "/api/newsletter", { email: "fan@example.test" });
  check("resubscribing restores them", (await prisma.newsletterSubscriber.findFirstOrThrow()).unsubscribedAt === null);

  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  r = await call("POST", "/api/admin/team", { name: "", title: "Director", grp: "board" });
  check("team needs a name", r.status === 400, r);
  r = await call("POST", "/api/admin/team", { name: "Test Director", title: "Director", grp: "board", photo: "data:text/plain;base64,aGVsbG8=" });
  check("bad photo refused, nothing created", r.status === 400 && (await prisma.teamMember.count()) === 0, r);
  r = await call("POST", "/api/admin/team", { name: "Test Director", title: "Director", grp: "board", sortOrder: 1, photo: png });
  check("add board member with photo", r.status === 200 && r.data.member.photoUrl?.startsWith("/uploads/team/"), r);
  const mid = r.data.member.id; const photo = r.data.member.photoUrl;
  r = await call("GET", photo);
  check("photo uploaded after the build is served", r.status === 200 && String(r.headers.get("content-type")) === "image/png", r.status);
  check("upload route refuses path tricks", (await call("GET", "/uploads/..%2F..%2Fpackage.json")).status === 404 && (await call("GET", "/uploads/team/x.txt")).status === 404);
  r = await call("POST", "/api/admin/team", { name: "Test Manager", title: "General Manager", grp: "management", sortOrder: 2 });
  check("add management member without photo", r.status === 200, r);
  await home(); await new Promise((res) => setTimeout(res, 1500)); h = await home();
  check("homepage shows the board section straight away", h.includes("Board of Directors &amp; Management") && h.includes("Test Director") && h.includes("Corporate &amp; Management Team"));
  r = await call("PUT", `/api/admin/team/${mid}`, { name: "Test Director", title: "Chairman", grp: "board", active: false });
  check("hide a member, photo kept", r.status === 200 && r.data.member.photoUrl === photo, r);
  await home(); await new Promise((res) => setTimeout(res, 1500)); h = await home();
  check("hidden member not shown", !h.includes("Test Director") && h.includes("Test Manager"));
  r = await call("DELETE", `/api/admin/team/${mid}`);
  check("delete member", r.status === 200 && (await call("GET", photo)).status === 404, r);

  // review approval shows up on the homepage without a redeploy
  const product = await prisma.product.findFirstOrThrow();
  const rev = await prisma.review.create({ data: { quote: "Arrived quickly and well packed", author: "Real Buyer", rating: 5, status: "pending", productId: product.id } });
  r = await call("PATCH", `/api/admin/reviews/${rev.id}`, { status: "approved" });
  check("approve review", r.status === 200, r);
  await home(); await new Promise((res) => setTimeout(res, 1500)); h = await home();
  check("approved review appears on homepage without redeploy", h.includes("Arrived quickly and well packed") && h.includes(product.name.replace(/&/g, "&amp;")));
  r = await call("DELETE", `/api/admin/reviews/${rev.id}`);
  await home(); await new Promise((res) => setTimeout(res, 1500)); h = await home();
  check("deleted review disappears", !h.includes("Arrived quickly and well packed"));

  console.log(`\n${pass}/${pass + fail} passed`);
  await prisma.$disconnect(); process.exit(fail ? 1 : 0);
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
