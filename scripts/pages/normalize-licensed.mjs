#!/usr/bin/env node
/**
 * One pass to make every surface say "Licensed & Insured".
 *
 * Richard confirmed licensing on 2026-10-17 and again on 2026-10-27, and asked
 * that it not come back as a one-word edit scattered across the site months
 * from now. So this normalises the CMS alongside the code change rather than
 * leaving the two to drift.
 *
 * Also fixes a sentence-case slip on the homepage hero, where "licensed"
 * followed a full stop in lower case.
 *
 * Idempotent.
 */
import { execFileSync } from "node:child_process";

const DB = "monarch-pro-wash-db";
const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const d1 = (sql) => {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
};

/** Order matters: the sentence-case fix runs before the phrase swaps. */
const RULES = [
  // "...gets damaged. licensed, insured and owner-run" on the homepage hero.
  [/\. licensed, insured/g, ". Licensed, insured"],
  [/\bFully Insured\b/g, "Licensed & Insured"],
  [/\bfully insured\b/g, "licensed and insured"],
  [/\bFully insured\b/g, "Licensed and insured"],
];

const slugs = d1(
  "SELECT slug FROM ec_pages WHERE deleted_at IS NULL AND (" +
    "sections LIKE '%Fully Insured%' OR sections LIKE '%fully insured%' " +
    "OR sections LIKE '%Fully insured%' OR sections LIKE '%. licensed, insured%')",
).map((r) => r.slug);

console.error(`${slugs.length} page(s) to normalise`);

let changed = 0;
for (const slug of slugs) {
  const [row] = d1(`SELECT sections FROM ec_pages WHERE slug=${q(slug)} AND deleted_at IS NULL`);
  if (!row) continue;
  let s = row.sections;
  const before = s;
  for (const [re, to] of RULES) s = s.replace(re, to);
  if (s === before) continue;
  d1(`UPDATE ec_pages SET sections=${q(s)}, updated_at=datetime('now') WHERE slug=${q(slug)} AND deleted_at IS NULL;`);
  console.log(`ok   ${slug}`);
  changed++;
}
console.log(`\nnormalised ${changed} page(s)`);
