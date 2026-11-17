#!/usr/bin/env node
/**
 * Remove D1 rows for assessments past the retention window.
 *
 * R2's lifecycle rule deletes the objects on its own schedule. It cannot touch
 * D1, so without this the index keeps rows whose record and photos are gone,
 * and a report link for one of them would resolve to a 404 from storage rather
 * than the clean 404 a dead link should give.
 *
 * NOT ON A CRON, and this is a real gap rather than an oversight. A Cloudflare
 * cron trigger invokes the Worker's `scheduled()` export, and the Worker
 * entrypoint here is owned by @astrojs/cloudflare, which does not expose one.
 * Wiring it would mean replacing the adapter's entrypoint with a custom
 * wrapper, which is a larger change than this job is worth. Run it by hand, or
 * from anything that can run a command on a schedule:
 *
 *     node scripts/wca/prune-expired.mjs            # report only
 *     node scripts/wca/prune-expired.mjs --apply    # delete
 */
import { execFileSync } from "node:child_process";
import { RETENTION_MONTHS } from "../../src/lib/wca/config.ts";
import { TABLE } from "../../src/lib/wca/db.ts";

const DB = "monarch-pro-wash-db";
const APPLY = process.argv.includes("--apply");

const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const d1 = (sql) => {
  const out = execFileSync(
    "npx",
    ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] },
  );
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
};

const cutoff = new Date();
cutoff.setMonth(cutoff.getMonth() - RETENTION_MONTHS);
const before = cutoff.toISOString();

const rows = d1(
  `SELECT id, customer_name, created_at FROM ${TABLE} WHERE created_at < ${q(before)} ORDER BY created_at;`,
);

if (rows.length === 0) {
  console.log(`Nothing older than ${before.slice(0, 10)} (${RETENTION_MONTHS} months).`);
  process.exit(0);
}

for (const r of rows) console.log(`  ${r.created_at.slice(0, 10)}  ${r.id}  ${r.customer_name}`);

if (!APPLY) {
  console.log(`\n${rows.length} row(s) past retention. Re-run with --apply to delete them.`);
  process.exit(0);
}

for (const r of rows) d1(`DELETE FROM ${TABLE} WHERE id = ${q(r.id)};`);
console.log(`\ndeleted ${rows.length} row(s)`);
