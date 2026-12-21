/* End-to-end test of password sign-in, sign-up, reset, devices and security settings.
   Run against a local build started with SOLANGI_FORCE_DEMO_OTP=1 (code 123456):
   DATABASE_URL=file:... npx tsx scripts/check-auth.ts http://localhost:3100
   It creates and changes test users (phones 032155500xx) — never point it at the live site. */
import { PrismaClient } from "@prisma/client";

const BASE = process.argv[2] || "http://localhost:3100";
const prisma = new PrismaClient();
let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || extra === undefined ? "" : `  → ${JSON.stringify(extra)}`}`);
}

class Browser {
  cookies = new Map<string, string>();
  lastSetCookie: string[] = [];
  constructor(public ua = "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36") {}
  async call(method: string, path: string, body?: unknown) {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        "content-type": "application/json",
        "user-agent": this.ua,
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
    this.lastSetCookie = res.headers.getSetCookie();
    for (const c of this.lastSetCookie) {
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      const k = kv.slice(0, i);
      const v = kv.slice(i + 1);
      if (!v || /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(c)) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data: data as Record<string, any> };
  }
  post(path: string, body: unknown = {}) {
    return this.call("POST", path, body);
  }
  get(path: string) {
    return this.call("GET", path);
  }
  async me() {
    return (await this.get("/api/auth/me")).data.user as Record<string, any> | null;
  }
}

const PHONE = "03215550001";
const EMAIL = "e2e.alice@example.test";
const PW = "Secret123";

async function main() {
  await prisma.otpChallenge.deleteMany({ where: { phone: { startsWith: "032155500" } } });
  await prisma.user.deleteMany({ where: { phone: { in: [PHONE, "03215550002", "03215550003", "03215550009"] } } });
  await prisma.user.deleteMany({ where: { email: { in: [EMAIL, "e2e.alice2@example.test", "e2e.legacy@example.test", "e2e.bob@example.test"] } } });

  const a = new Browser();
  // --- Sign-up
  let r = await a.post("/api/auth/register", { name: "Alice", phone: "12345", email: EMAIL, password: PW });
  check("register rejects a bad mobile", r.status === 400, r);
  r = await a.post("/api/auth/register", { name: "Alice", phone: PHONE, email: EMAIL, password: "short" });
  check("register rejects a weak password", r.status === 400, r);
  r = await a.post("/api/auth/register", { name: "Alice", phone: "+92 321 5550001", email: EMAIL, password: PW });
  check("register sends a code (+92 spelling accepted)", r.status === 200 && r.data.phone === PHONE, r);
  check("no account exists before the code", !(await prisma.user.findUnique({ where: { phone: PHONE } })));
  r = await a.post("/api/auth/verify-otp", { phone: PHONE, code: "000000", purpose: "register" });
  check("wrong code refused", r.status === 401, r);
  r = await a.post("/api/auth/verify-otp", { phone: PHONE, code: "123456", purpose: "register" });
  check("right code creates the account and signs in", r.status === 200 && r.data.user?.phone === PHONE, r);
  let me = await a.me();
  check("/me shows the new user with a password", me?.phone === PHONE && me?.hasPassword === true, me);
  const created = await prisma.user.findUniqueOrThrow({ where: { phone: PHONE } });
  check("password is stored hashed", created.passwordHash?.startsWith("scrypt$") === true);

  const dup = new Browser();
  r = await dup.post("/api/auth/register", { name: "Xavier", phone: PHONE, email: "other@example.test", password: PW });
  check("same mobile can't register twice", r.status === 409, r);
  r = await dup.post("/api/auth/register", { name: "Xavier", phone: "03215550002", email: EMAIL.toUpperCase(), password: PW });
  check("same email can't register twice", r.status === 409, r);

  // --- Sign-in
  await a.post("/api/auth/logout");
  check("logout signs out", (await a.me()) === null);
  r = await a.post("/api/auth/login", { login: "0321 5550001", password: "Wrong1234", remember: true });
  check("wrong password refused without saying which part", r.status === 401 && /mobile number\/email or password/.test(r.data.error), r);
  r = await a.post("/api/auth/login", { login: "+923215550001", password: PW, remember: false });
  check("sign in with +92 mobile", r.status === 200, r);
  check("no 'remember me' → cookie ends with the browser", a.lastSetCookie.some((c) => c.startsWith("solangi_session=") && !/Max-Age/i.test(c)), a.lastSetCookie);
  await a.post("/api/auth/logout");
  r = await a.post("/api/auth/login", { login: EMAIL.toUpperCase(), password: PW, remember: true });
  check("sign in with email (any case)", r.status === 200, r);
  check("'remember me' → 30-day cookie", a.lastSetCookie.some((c) => /Max-Age=2592000/i.test(c)), a.lastSetCookie);

  // --- Lockout
  const l = new Browser();
  for (let i = 0; i < 5; i++) await l.post("/api/auth/login", { login: PHONE, password: "Wrong1234" });
  r = await l.post("/api/auth/login", { login: PHONE, password: PW });
  check("5 wrong passwords lock the account, even with the right one", r.status === 429, r);
  await prisma.user.update({ where: { phone: PHONE }, data: { lockedUntil: null, failedLogins: 0 } });

  // --- Devices
  const b = new Browser("Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36");
  r = await b.post("/api/auth/login", { login: PHONE, password: PW, remember: true });
  check("second device signs in", r.status === 200, r);
  let sec = (await a.get("/api/account/security")).data;
  check("security lists both devices", sec.devices?.length === 2, sec.devices);
  check("current device is marked", sec.devices?.filter((d: any) => d.current).length === 1);
  check("device names from the browser", sec.devices?.some((d: any) => d.device === "Chrome on Android"), sec.devices);
  check("sign-in history recorded", sec.logins?.length >= 3, sec.logins);
  const other = sec.devices.find((d: any) => !d.current);
  r = await a.post("/api/account/security", { action: "revoke", sessionId: other.id });
  check("sign out one device", r.status === 200, r);
  check("that device is signed out at once", (await b.me()) === null);
  check("this device stays signed in", (await a.me())?.phone === PHONE);
  r = await b.get("/api/cart");
  check("signed-out device can't use the API", r.status === 401, r);

  // --- Change password signs out other devices
  await b.post("/api/auth/login", { login: PHONE, password: PW, remember: true });
  r = await a.post("/api/account/security", { action: "password", current: "nope1234", password: "NewSecret456" });
  check("change password needs the current one", r.status === 401, r);
  r = await a.post("/api/account/security", { action: "password", current: PW, password: "NewSecret456" });
  check("change password", r.status === 200, r);
  check("other device signed out after password change", (await b.me()) === null);
  check("this device still signed in after password change", (await a.me())?.phone === PHONE);
  r = await b.post("/api/auth/login", { login: PHONE, password: PW });
  check("old password stops working", r.status === 401, r);
  r = await b.post("/api/auth/login", { login: PHONE, password: "NewSecret456" });
  check("new password works", r.status === 200, r);

  // --- Logout all
  r = await a.post("/api/account/logout-all");
  check("sign out all other devices", r.status === 200 && (await b.me()) === null && (await a.me()) !== null);

  // --- Change email
  r = await a.post("/api/account/security", { action: "emailStart", email: "e2e.alice2@example.test", password: "bad" });
  check("change email needs the password", r.status === 401, r);
  await prisma.user.update({ where: { phone: PHONE }, data: { failedLogins: 0 } });
  r = await a.post("/api/account/security", { action: "emailStart", email: "e2e.alice2@example.test", password: "NewSecret456" });
  check("change email sends a code to the new address", r.status === 200 && r.data.emailMasked, r);
  check("email not changed before the code", (await prisma.user.findUniqueOrThrow({ where: { phone: PHONE } })).email === EMAIL);
  r = await a.post("/api/account/security", { action: "emailConfirm", code: "123456" });
  check("confirm new email", r.status === 200, r);
  r = await b.post("/api/auth/login", { login: "e2e.alice2@example.test", password: "NewSecret456" });
  check("sign in with the new email", r.status === 200, r);

  // --- Profile no longer changes email
  await a.call("PATCH", "/api/account/profile", { name: "Alice A", email: "hijack@example.test" });
  const afterProfile = await prisma.user.findUniqueOrThrow({ where: { phone: PHONE } });
  check("profile save can't change the email", afterProfile.email === "e2e.alice2@example.test" && afterProfile.name === "Alice A", afterProfile.email);

  // --- Change phone
  r = await a.post("/api/account/security", { action: "phone", phone: "03215550003", password: "NewSecret456" });
  check("change mobile", r.status === 200, r);
  r = await b.post("/api/auth/login", { login: "03215550003", password: "NewSecret456" });
  check("sign in with the new mobile", r.status === 200, r);
  r = await b.post("/api/auth/login", { login: PHONE, password: "NewSecret456" });
  check("old mobile no longer signs in", r.status === 401, r);

  // --- Two-step sign-in
  r = await a.post("/api/account/security", { action: "twoFactor", enabled: true, password: "NewSecret456" });
  check("turn on two-step sign-in", r.status === 200, r);
  const c = new Browser();
  r = await c.post("/api/auth/login", { login: "03215550003", password: "NewSecret456", remember: true });
  check("password alone asks for a code", r.status === 200 && r.data.twoFactor === true && (await c.me()) === null, r);
  r = await c.post("/api/auth/verify-otp", { phone: "03215550003", code: "111111", purpose: "2fa" });
  check("wrong 2-step code refused", r.status === 401, r);
  r = await c.post("/api/auth/resend-code", { phone: "03215550003", purpose: "2fa" });
  check("resend waits a minute", r.status === 429, r);
  r = await c.post("/api/auth/verify-otp", { phone: "03215550003", code: "123456", purpose: "2fa" });
  const twoStepCookie = c.lastSetCookie;
  check("right 2-step code signs in", r.status === 200 && (await c.me())?.phone === "03215550003", r);
  check("2-step keeps 'remember me'", twoStepCookie.some((x) => /Max-Age=2592000/i.test(x)), twoStepCookie);
  await a.post("/api/account/security", { action: "twoFactor", enabled: false, password: "NewSecret456" });

  // --- Older account with no password → Forgot password link
  await prisma.user.create({ data: { phone: "03215550009", name: "Legacy", email: "e2e.legacy@example.test" } });
  const d = new Browser();
  r = await d.post("/api/auth/login", { login: "03215550009", password: "Anything1" });
  check("no-password account is told to use Forgot password", r.status === 401 && /Forgot password/.test(r.data.error), r);
  r = await d.post("/api/auth/forgot", { email: "nobody@example.test" });
  check("forgot with unknown email gives the same answer", r.status === 200 && !r.data.demoLink, r);
  r = await d.post("/api/auth/forgot", { email: "e2e.legacy@example.test", locale: "en" });
  check("forgot emails a link", r.status === 200 && typeof r.data.demoLink === "string", r);
  const token = new URL(r.data.demoLink).searchParams.get("token")!;
  check("link points to the reset page", r.data.demoLink.includes("/en/auth/reset?token="), r.data.demoLink);
  r = await d.post("/api/auth/forgot", { email: "e2e.legacy@example.test" });
  check("a second link waits a minute", r.status === 200 && !r.data.demoLink, r);
  r = await d.get(`/api/auth/reset?token=${token}`);
  check("link checks as valid", r.data.valid === true, r);
  r = await d.post("/api/auth/reset", { token, password: "weak" });
  check("reset rejects a weak password", r.status === 400, r);
  r = await d.post("/api/auth/reset", { token, password: "Legacy1234" });
  check("reset sets the password", r.status === 200, r);
  r = await d.post("/api/auth/reset", { token, password: "Legacy5678" });
  check("link works only once", r.status === 410, r);
  r = await d.post("/api/auth/login", { login: "e2e.legacy@example.test", password: "Legacy1234" });
  check("legacy account signs in with the new password", r.status === 200, r);
  r = await d.post("/api/auth/register", { name: "Lena", phone: "03215550009", email: "x@example.test", password: PW });
  check("registering an existing number says sign in", r.status === 409 && /Sign in/.test(r.data.error), r);

  // --- Admin
  const admin = await prisma.user.findFirstOrThrow({ where: { role: "admin" } });
  const ad = new Browser();
  r = await ad.post("/api/auth/login", { login: admin.phone, password: "whatever1" });
  check("admin can't use the customer sign-in", r.status === 403, r);
  r = await ad.post("/api/auth/admin-reset", { action: "request", login: admin.phone });
  r = await ad.post("/api/auth/admin-reset", { action: "confirm", login: admin.phone, code: "123456", password: "AdminPass1" });
  check("admin sets a password and is signed in", r.status === 200 && (await ad.me())?.role === "admin", r);
  r = await ad.post("/api/auth/logout");
  r = await ad.post("/api/auth/admin-login", { login: admin.phone, password: "AdminPass1" });
  check("admin password sign-in still works", r.status === 200 && (await ad.me())?.role === "admin", r);
  r = await ad.get("/api/account/security");
  check("admin sign-in is a tracked device", r.data.devices?.length >= 1, r.data);
  r = await ad.post("/api/auth/forgot", { email: admin.email ?? "x@x.x" });
  check("forgot link is never made for admin accounts", r.status === 200 && !r.data.demoLink, r);

  // --- Old endpoint gone
  r = await d.post("/api/auth/request-otp", { phone: "03215550009", email: "e2e.legacy@example.test" });
  check("email-code sign-in endpoint removed", r.status === 404 || r.status === 405, r.status);

  console.log(`\n${pass}/${pass + fail} passed`);
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
