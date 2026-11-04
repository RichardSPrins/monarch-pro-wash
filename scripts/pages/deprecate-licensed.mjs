#!/usr/bin/env node
/**
 * Remove every "licensed" claim from the site. "Fully insured" is the only form.
 *
 * WHY, AND WHY THIS IS A REVERSAL
 * On 2026-10-18 scripts/pages/normalize-licensed.mjs ran the opposite pass,
 * turning "Fully Insured" into "Licensed & Insured" everywhere. That is now
 * withdrawn. Richard's reasoning, 2026-11-03: Idaho's contractor registration
 * applies to construction, remodeling and improvement work. Exterior cleaning
 * does not fall under it at ANY job value, including over $2,000. So there is
 * no licence for this work to hold, and advertising one is a false credential
 * rather than a harmless rounding up.
 *
 * This claim has now flipped twice, which is why the reasoning is written into
 * docs/decisions/0002-insured-not-licensed.md and into the TRUE CLAIMS block in
 * src/content/copy/shared.ts. Read those before changing it a third time.
 *
 * SCOPE
 *   ec_pages  52 rows (home, about, services hub, 8 service pages, 40 SIA
 *             pages, terms) - the claim is in hero eyebrows, trust badges,
 *             why-items, CTA subheads and credential labels.
 *   ec_faqs    1 row (slug licensed-and-insured). The QUESTION already reads
 *             "Are you insured?", so only the answer carries the word. The slug
 *             is left alone deliberately: it is not a URL, it appears in
 *             .emdash/seed.json, and churning it buys nothing.
 *
 * Code-resident copy is NOT handled here - that lives in shared.ts,
 * TrustBarBadges, CtaSpotlight, estimate.astro, property-services.astro,
 * llms.txt.ts and [area]/[service].astro, all edited directly.
 *
 * ORDER MATTERS. The rules run longest-match first so that
 * "Licensed, Insured & Owner-Operated" is not first mangled by the bare
 * "Licensed & Insured" rule. Verified by a zero-residue check at the end.
 *
 * Idempotent: a second run finds nothing and changes nothing.
 */
import { execFileSync } from "node:child_process";

const DB = "monarch-pro-wash-db";
const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const d1 = (sql) => {
  const out = execFileSync(
    "npx",
    ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] },
  );
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
};

/** Longest first. Each left side must not be a prefix of a later left side. */
const RULES = [
  ["Licensed, Insured & Owner-Operated", "Fully Insured & Owner-Operated"],
  ["Licensed & Insured in Idaho", "Fully Insured in Idaho"],
  ["Licensed and insured, with", "Fully insured, with"],
  ["licensed, insured and owner-run", "fully insured and owner-run"],
  ["Licensed, insured and owner-run", "Fully insured and owner-run"],
  ["licensed and insured and owner-operated", "fully insured and owner-operated"],
  ["Licensed & Insured", "Fully Insured"],
  ["Licensed and insured", "Fully insured"],
  ["licensed and insured", "fully insured"],
  ["Licensed, insured", "Fully insured"],
  ["licensed, insured", "fully insured"],
];

const apply = (s) => RULES.reduce((acc, [a, b]) => acc.split(a).join(b), s);

let pages = 0;
for (const row of d1(
  `SELECT slug, sections FROM ec_pages WHERE deleted_at IS NULL AND lower(sections) LIKE '%licens%';`,
)) {
  const after = apply(row.sections);
  if (after === row.sections) continue;
  d1(
    `UPDATE ec_pages SET sections=${q(after)}, updated_at=datetime('now') ` +
      `WHERE slug=${q(row.slug)} AND deleted_at IS NULL;`,
  );
  pages++;
  console.log("  page", row.slug);
}

let faqs = 0;
for (const row of d1(
  `SELECT id, slug, answer FROM ec_faqs WHERE deleted_at IS NULL AND lower(answer) LIKE '%licens%';`,
)) {
  const after = apply(row.answer);
  if (after === row.answer) continue;
  d1(`UPDATE ec_faqs SET answer=${q(after)}, updated_at=datetime('now') WHERE id=${q(row.id)};`);
  faqs++;
  console.log("  faq ", row.slug, "->", after);
}

console.log(`\n${pages} pages, ${faqs} faqs updated`);

// Zero-residue check across every content table that can carry prose.
let bad = 0;
for (const [t, col] of [
  ["ec_pages", "sections"],
  ["ec_faqs", "answer"],
  ["ec_faqs", "question"],
  ["ec_services", "description"],
  ["ec_service_categories", "description"],
]) {
  const n = d1(
    `SELECT count(*) AS n FROM ${t} WHERE deleted_at IS NULL AND lower(${col}) LIKE '%licens%';`,
  )[0].n;
  if (n) {
    console.error(`RESIDUE ${t}.${col}: ${n} rows still say "licens"`);
    bad += n;
  }
}
console.log(bad ? "FAILED" : "clean: no 'licens' left in content");
process.exit(bad ? 1 : 0);
