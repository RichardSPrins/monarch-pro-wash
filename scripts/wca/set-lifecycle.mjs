#!/usr/bin/env node
/**
 * R2 retention for assessment records and photos.
 *
 * THE RULE THIS EXISTS TO AVOID INHERITING: the bucket already has
 * `quote-photos-90d`, which expires objects under `quote-photos/` after 90
 * days. That rule is prefix-scoped, so `wca/` does not inherit it, and this
 * adds the right rule for `wca/` rather than leaving it with none.
 *
 * Why 24 months and not 90 days: a plan customer is re-scored months later and
 * the report shows the previous rating beside the new one. A 90-day sweep
 * would delete the "before" half of every comparison the tool is built to
 * make.
 *
 * R2 lifecycle only removes the objects. The matching D1 rows are removed by
 * scripts/wca/prune-expired.mjs, which has to be run; there is no cron wired
 * for it (see docs/wca.md).
 */
import { execFileSync } from "node:child_process";
import { RETENTION_DAYS, R2_PREFIX } from "../../src/lib/wca/config.ts";

const BUCKET = "monarch-pro-wash-media";
const NAME = "wca-24mo";

const run = (args) =>
  execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const before = run(["r2", "bucket", "lifecycle", "list", BUCKET]);
if (before.includes(NAME)) {
  console.log(`${NAME} already set. Nothing to do.\n`);
} else {
  run([
    "r2", "bucket", "lifecycle", "add", BUCKET,
    "--name", NAME,
    "--prefix", R2_PREFIX,
    "--expire-days", String(RETENTION_DAYS),
  ]);
  console.log(`added ${NAME}: ${R2_PREFIX} expires after ${RETENTION_DAYS} days\n`);
}

console.log(run(["r2", "bucket", "lifecycle", "list", BUCKET]));
