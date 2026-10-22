#!/usr/bin/env node
/**
 * Populate the `tag` taxonomy, which exists and is bound to posts but has
 * never had a term in it, which is why every post's sidebar says "No tags yet".
 *
 * Tags here are the SERVICES a post is actually about. That is a statement of
 * fact about the article rather than an editorial guess, it matches the slugs
 * used everywhere else on the site, and it gives /tag/<slug> pages that collect
 * every article touching one service. Only the eight published services appear.
 *
 * Idempotent. Re-running adds nothing.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const DB = "monarch-pro-wash-db";
const APPLY = process.argv.includes("--apply");
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const ulid = () => {
  let t = Date.now(), s = "";
  for (let i = 9; i >= 0; i--) { s = B32[t % 32] + s; t = Math.floor(t / 32); }
  for (let i = 0; i < 16; i++) s += B32[Math.floor(Math.random() * 32)];
  return s;
};
const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

/** post slug -> [[term slug, term label], ...] */
const TAGS = {
  "soft-washing-vs-pressure-washing":        [["soft-washing", "Soft Washing"], ["pressure-washing", "Pressure Washing"]],
  "black-streaks-on-roof":                   [["roof-cleaning", "Roof Cleaning"], ["soft-washing", "Soft Washing"]],
  "when-should-you-clean-your-gutters":      [["gutter-cleaning", "Gutter Cleaning"]],
  "why-hard-water-stains-your-windows":      [["window-cleaning", "Window Cleaning"]],
  "should-you-seal-concrete-driveway-idaho": [["concrete-sealing", "Concrete Sealing"]],
  "how-much-does-pressure-washing-cost-in-boise": [["pressure-washing", "Pressure Washing"]],
  "how-much-does-roof-cleaning-cost-in-boise":    [["roof-cleaning", "Roof Cleaning"]],
  "what-does-post-construction-cleanup-include":  [["post-construction-cleanup", "Post-Construction Cleanup"]],
  "graffiti-removal-boise-businesses":       [["graffiti-removal", "Graffiti Removal"]],
  "how-often-should-you-wash-your-house":    [["soft-washing", "Soft Washing"], ["pressure-washing", "Pressure Washing"]],
};

const out = execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command",
  "SELECT id, slug FROM ec_posts WHERE deleted_at IS NULL"],
  { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
const posts = JSON.parse(out.slice(out.indexOf("[")))[0].results;
const idBySlug = Object.fromEntries(posts.map((p) => [p.slug, p.id]));

const missing = Object.keys(TAGS).filter((s) => !idBySlug[s]);
if (missing.length) {
  console.error("FAIL unknown post slug(s), refusing to guess: " + missing.join(", "));
  process.exit(1);
}

const sql = [];
const terms = new Map();
for (const list of Object.values(TAGS)) for (const [slug, label] of list) terms.set(slug, label);
for (const [slug, label] of terms) {
  const id = ulid();
  sql.push(
    `INSERT INTO taxonomies (id, name, slug, label, parent_id, data, locale, translation_group) ` +
      `SELECT ${q(id)}, 'tag', ${q(slug)}, ${q(label)}, NULL, NULL, 'en', ${q(id)} ` +
      `WHERE NOT EXISTS (SELECT 1 FROM taxonomies WHERE name='tag' AND slug=${q(slug)});`,
  );
}
let links = 0;
for (const [postSlug, list] of Object.entries(TAGS)) {
  for (const [termSlug] of list) {
    links++;
    sql.push(
      `INSERT INTO content_taxonomies (collection, entry_id, taxonomy_id) ` +
        `SELECT 'posts', ${q(idBySlug[postSlug])}, (SELECT id FROM taxonomies WHERE name='tag' AND slug=${q(termSlug)}) ` +
        `WHERE NOT EXISTS (SELECT 1 FROM content_taxonomies ct JOIN taxonomies t ON t.id=ct.taxonomy_id ` +
        `WHERE ct.collection='posts' AND ct.entry_id=${q(idBySlug[postSlug])} AND t.name='tag' AND t.slug=${q(termSlug)});`,
    );
  }
}

console.log(sql.join("\n"));
if (!APPLY) { console.log(`\n(dry run: ${terms.size} tags, ${links} links. re-run with --apply)`); process.exit(0); }
const f = "/tmp/migrate-post-tags.sql";
writeFileSync(f, sql.join("\n"));
execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--file", f, "-y"],
  { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
console.log(`\napplied: ${terms.size} tags, ${links} links`);
