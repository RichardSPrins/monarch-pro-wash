#!/usr/bin/env node
/**
 * Move post categories off the ad-hoc `topic` string field and onto EmDash's
 * `category` taxonomy, which has existed and been bound to `posts` all along
 * with nothing in it. That emptiness is why every post's sidebar has been
 * saying "No categories".
 *
 * WHY THE TOPIC FIELD EXISTED. The posts field was originally called
 * `category`, and filtering on it silently matched zero rows: the where-builder
 * resolves FIELD metadata by slug, and `services.category` is a reference
 * field, so posts inherited the wrong column type. Renaming it to `topic` was
 * the fix at the time.
 *
 * That trap does not apply to a taxonomy. From query.ts: "Taxonomy names are
 * detected automatically and filtered via JOIN", on a different path from
 * column filters entirely, so `where: { category }` now resolves the taxonomy
 * rather than colliding with the services field.
 *
 * Idempotent: existing terms and assignments are left alone.
 *
 *   node scripts/migrate-post-categories.mjs            # print the SQL
 *   node scripts/migrate-post-categories.mjs --apply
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
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const d1 = (sql) => {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
};

const posts = d1(
  "SELECT id, slug, topic FROM ec_posts WHERE deleted_at IS NULL AND topic IS NOT NULL AND topic <> ''",
);
const topics = [...new Set(posts.map((p) => p.topic))].sort();
console.error(`${posts.length} posts across ${topics.length} topics: ${topics.join(", ")}`);

const sql = [];
const termIdFor = {};
for (const label of topics) {
  const id = ulid();
  termIdFor[label] = id;
  // The term row. `name` is the taxonomy it belongs to, matching how the
  // existing `topics` terms are stored.
  sql.push(
    `INSERT INTO taxonomies (id, name, slug, label, parent_id, data, locale, translation_group) ` +
      `SELECT ${q(id)}, 'category', ${q(slugify(label))}, ${q(label)}, NULL, NULL, 'en', ${q(id)} ` +
      `WHERE NOT EXISTS (SELECT 1 FROM taxonomies WHERE name='category' AND slug=${q(slugify(label))});`,
  );
}

for (const p of posts) {
  const slug = slugify(p.topic);
  sql.push(
    `INSERT INTO content_taxonomies (collection, entry_id, taxonomy_id) ` +
      `SELECT 'posts', ${q(p.id)}, (SELECT id FROM taxonomies WHERE name='category' AND slug=${q(slug)}) ` +
      `WHERE NOT EXISTS (` +
      `SELECT 1 FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id ` +
      `WHERE ct.collection='posts' AND ct.entry_id=${q(p.id)} AND t.name='category' AND t.slug=${q(slug)});`,
  );
}

console.log(sql.join("\n"));
if (!APPLY) { console.log("\n(dry run. re-run with --apply)"); process.exit(0); }

const f = "/tmp/migrate-post-categories.sql";
writeFileSync(f, sql.join("\n"));
execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--file", f, "-y"],
  { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
console.log(`\napplied: ${topics.length} terms, ${posts.length} assignments`);
