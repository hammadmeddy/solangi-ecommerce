/**
 * Simulates one browser (localStorage) and the server CartItem table across
 * sign-ins, refreshes and sign-outs, using the same sync decisions as
 * CartProvider. Run: npx tsx scripts/check-cart-sync.ts
 */
import assert from "node:assert/strict";
import type { CartLine } from "../src/lib/cart";
import { planSignedInSync, planSignedOutSync, type LocalCart } from "../src/lib/cart-sync";

const sleeve: CartLine = {
  productId: "sleeve",
  name: "Laptop sleeve",
  category: "Bags",
  categoryId: "bags",
  pricePkr: 2500,
  qty: 1,
};
const mug: CartLine = { ...sleeve, productId: "mug", name: "Mug", pricePkr: 800 };
const pen: CartLine = { ...sleeve, productId: "pen", name: "Pen", pricePkr: 100 };

class World {
  /** Browser: what CartProvider keeps in localStorage. */
  local: LocalCart = { lines: [], owner: null };
  /** Server: CartItem rows per user. */
  server = new Map<string, CartLine[]>();
  /** Who is signed in this browser right now. */
  user: string | null = null;

  /** Page load / auth change: the CartProvider effect. */
  sync() {
    if (!this.user) {
      const { lines } = planSignedOutSync(this.local);
      this.local = { lines, owner: null };
      return;
    }
    const serverLines = this.server.get(this.user) ?? [];
    const { lines, pushToServer } = planSignedInSync(this.local, this.user, serverLines);
    if (pushToServer) this.server.set(this.user, lines);
    this.local = { lines, owner: this.user };
  }
  signIn(user: string) {
    this.user = user;
    this.sync();
  }
  signOut() {
    this.user = null;
    this.sync();
  }
  /** addProduct / setQty: local write + PUT when signed in. */
  add(line: CartLine, qty = 1) {
    const prev = this.local.lines;
    const hit = prev.find((l) => l.productId === line.productId);
    const lines = hit
      ? prev.map((l) => (l.productId === line.productId ? { ...l, qty: l.qty + qty } : l))
      : [...prev, { ...line, qty }];
    this.local = { lines, owner: this.user };
    if (this.user) this.server.set(this.user, lines);
  }
  qty(id: string) {
    return this.local.lines.find((l) => l.productId === id)?.qty ?? 0;
  }
  serverQty(user: string, id: string) {
    return this.server.get(user)?.find((l) => l.productId === id)?.qty ?? 0;
  }
}

const cases: [string, () => void][] = [
  [
    "same account signs in repeatedly: quantities stay put",
    () => {
      const w = new World();
      w.add(sleeve); // guest
      w.signIn("alice");
      assert.equal(w.qty("sleeve"), 1, "after first sign-in");
      for (let i = 0; i < 8; i++) {
        w.signOut();
        w.signIn("alice");
      }
      assert.equal(w.qty("sleeve"), 1, "after 8 more sign-ins (browser)");
      assert.equal(w.serverQty("alice", "sleeve"), 1, "after 8 more sign-ins (server)");
    },
  ],
  [
    "refreshing while signed in never grows quantities",
    () => {
      const w = new World();
      w.signIn("alice");
      w.add(sleeve, 2);
      for (let i = 0; i < 5; i++) w.sync();
      assert.equal(w.qty("sleeve"), 2);
      assert.equal(w.serverQty("alice", "sleeve"), 2);
    },
  ],
  [
    "guest cart merges into the account once",
    () => {
      const w = new World();
      w.server.set("alice", [{ ...mug, qty: 1 }]);
      w.add(sleeve); // guest
      w.add(mug); // guest
      w.signIn("alice");
      assert.equal(w.qty("sleeve"), 1);
      assert.equal(w.qty("mug"), 2, "guest mug + saved mug");
      w.sync();
      w.sync();
      assert.equal(w.qty("mug"), 2, "merge does not repeat");
      assert.equal(w.serverQty("alice", "mug"), 2);
    },
  ],
  [
    "signing out clears the browser cart",
    () => {
      const w = new World();
      w.signIn("alice");
      w.add(sleeve);
      w.signOut();
      assert.deepEqual(w.local.lines, []);
      assert.equal(w.serverQty("alice", "sleeve"), 1, "alice keeps her saved cart");
    },
  ],
  [
    "a second person on the same browser does not get the first person's items",
    () => {
      const w = new World();
      w.signIn("alice");
      w.add(sleeve);
      w.signOut();
      w.signIn("bob");
      assert.equal(w.qty("sleeve"), 0, "bob's browser cart");
      assert.equal(w.serverQty("bob", "sleeve"), 0, "bob's server cart");
    },
  ],
  [
    "switching accounts without signing out never carries items across",
    () => {
      const w = new World();
      w.signIn("alice");
      w.add(sleeve);
      // Sign straight in as bob (e.g. alice's session expired, or verify-otp as another user).
      w.user = "bob";
      w.sync();
      assert.equal(w.qty("sleeve"), 0);
      assert.equal(w.serverQty("bob", "sleeve"), 0);
      w.add(pen);
      w.user = "alice";
      w.sync();
      assert.equal(w.qty("pen"), 0);
      assert.equal(w.qty("sleeve"), 1);
      assert.equal(w.serverQty("alice", "pen"), 0);
    },
  ],
  [
    "browser data from before this fix does not double on sign-in",
    () => {
      const w = new World();
      w.server.set("alice", [{ ...sleeve, qty: 3 }]);
      w.local = { lines: [{ ...sleeve, qty: 3 }], owner: undefined };
      w.signIn("alice");
      assert.equal(w.qty("sleeve"), 3);
      assert.equal(w.serverQty("alice", "sleeve"), 3);
    },
  ],
];

let failed = 0;
for (const [name, run] of cases) {
  try {
    run();
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed++;
    const e = err as assert.AssertionError;
    const detail = "actual" in e ? ` (got ${JSON.stringify(e.actual)}, want ${JSON.stringify(e.expected)})` : "";
    console.log(`FAIL  ${name}\n      ${e.message.split("\n")[0]}${detail}`);
  }
}
console.log(`\n${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
