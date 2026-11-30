// Syncs the production schema and seeds the catalog. Runs from `npm run build`,
// never from `npm install`, so a schema problem can't stop dependencies installing.
import { execSync, spawnSync } from "node:child_process";

const url = process.env.DATABASE_URL ?? "";
const isMysql = url.startsWith("mysql://");
const isServerDb = isMysql || url.startsWith("postgresql://");

if (!isServerDb) {
  console.log("[prepare-db] No MySQL/Postgres DATABASE_URL in this environment. Skipping.");
  process.exit(0);
}

/** Runs `prisma db push`, echoing its output; returns { ok, output }. */
function dbPush(extraArgs = []) {
  const res = spawnSync("npx", ["prisma", "db", "push", "--skip-generate", ...extraArgs], {
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  const output = `${res.stdout ?? ""}${res.stderr ?? ""}`;
  process.stdout.write(output);
  return { ok: res.status === 0, output };
}

/** Data-loss warnings Prisma printed ("  • ..." lines). */
function warningsOf(output) {
  return output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("•"))
    .map((l) => l.replace(/^•\s*/, ""));
}

/**
 * Two users must never share a referral code. Keep the code on the oldest-id user and
 * clear it on the others; ensureReferralCode() gives them a fresh one on their next visit.
 * No-op when the column doesn't exist yet (it is then added empty, so no duplicates).
 */
async function dedupeReferralCodes() {
  if (!isMysql) return;
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    const cols = await prisma.$queryRawUnsafe(
      "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'User' AND COLUMN_NAME = 'referralCode'",
    );
    if (Number(cols[0]?.n ?? 0) === 0) return;
    const cleared = await prisma.$executeRawUnsafe(`
      UPDATE \`User\` u
      JOIN (
        SELECT referralCode, MIN(id) AS keepId FROM \`User\`
        WHERE referralCode IS NOT NULL
        GROUP BY referralCode HAVING COUNT(*) > 1
      ) d ON u.referralCode = d.referralCode AND u.id <> d.keepId
      SET u.referralCode = NULL`);
    if (cleared > 0) console.log(`[prepare-db] Cleared ${cleared} duplicate referral code(s).`);
  } finally {
    await prisma.$disconnect();
  }
}

console.log("[prepare-db] Syncing tables...");
await dedupeReferralCodes();

let push = dbPush();
if (!push.ok) {
  const warnings = warningsOf(push.output);
  // Adding a unique constraint is only "data loss" in that it fails on duplicates, which
  // were just cleared. Anything else (dropped columns, type changes) needs a human.
  const onlyUniqueWarnings =
    warnings.length > 0 && warnings.every((w) => /^A unique constraint covering the columns/.test(w));
  if (!onlyUniqueWarnings) {
    console.error(
      "[prepare-db] `prisma db push` failed. If it reported data-loss warnings, review them and run `npm run db:push` by hand.",
    );
    process.exit(1);
  }
  console.log("[prepare-db] Only unique-constraint warnings; duplicates cleared, applying...");
  push = dbPush(["--accept-data-loss"]);
  if (!push.ok) process.exit(1);
}

console.log("[prepare-db] Seeding catalog...");
execSync("npx tsx prisma/seed.ts", { stdio: "inherit" });
