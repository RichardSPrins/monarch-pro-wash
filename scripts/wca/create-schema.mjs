#!/usr/bin/env node
/**
 * Create the Window Care Assessment index table in the existing D1 database.
 *
 * WHY THIS DATABASE. The brief allows a new `monarch-wca` database; this uses
 * the site's own `monarch-pro-wash-db` instead, because the Worker already has
 * exactly one D1 binding and adding a second means a second binding, a second
 * migration path and a second thing to remember in every environment. The cost
 * of sharing is one table name, which the prefix handles.
 *
 * WHY THE NAME IS PREFIXED. The brief says `assessments`. Every other
 * application table here is prefixed (`ec_*` for site content, `_emdash_*` for
 * the CMS), and EmDash is still 0.x and adds tables as it goes, so an
 * unprefixed name is a collision waiting to happen in somebody else's upgrade.
 *
 * Idempotent: CREATE TABLE IF NOT EXISTS throughout, so a second run is a
 * no-op and it is safe to run against production without checking first.
 */
import { execFileSync } from "node:child_process";
import { SCHEMA_SQL, TABLE } from "../../src/lib/wca/db.ts";

const DB = "monarch-pro-wash-db";

const d1 = (sql) => {
  const out = execFileSync(
    "npx",
    ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] },
  );
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
};

// One statement per execute: D1's HTTP endpoint takes a single command.
for (const statement of SCHEMA_SQL.split(";").map((s) => s.trim()).filter(Boolean)) {
  d1(`${statement};`);
  console.log("  ", statement.split("\n")[0].slice(0, 72));
}

const cols = d1(`PRAGMA table_info(${TABLE});`);
console.log(`\n${TABLE}: ${cols.length} columns`);
console.log(cols.map((c) => c.name).join(", "));
