#!/usr/bin/env node
/**
 * Refresh the `posts.magnet` dropdown from the Lead Magnets collection.
 *
 * The EmDash admin only renders a dropdown for `kind: "select"`, and a select's
 * options are stored statically on the field row. There is no "reference"
 * picker that queries a collection live (the entry-form renderer has no case
 * for `reference` at all - it falls through to a plain text input), so the
 * option list has to be materialised, which means it can go stale the moment a
 * magnet is added or renamed.
 *
 * Hence this script, and hence the two safeguards in it:
 *   - It runs as part of `npm run deploy`, so a deploy always ships a current list.
 *   - It preserves any slug a post already points at, even if that magnet was
 *     since deleted or unpublished. Dropping it would silently blank the field
 *     on save and detach the offer from the article.
 *
 * Run it yourself after adding a magnet in the CMS:  npm run magnets:sync
 */
import { execFileSync } from "node:child_process";

const DB = "monarch-pro-wash-db";
const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

const d1 = (sql) => {
  const out = execFileSync(
    "npx", ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] },
  );
  return JSON.parse(out)[0].results;
};

const magnets = d1(
  "SELECT slug, title, status FROM ec_magnets WHERE deleted_at IS NULL AND slug IS NOT NULL ORDER BY title",
);
const inUse = d1(
  "SELECT DISTINCT magnet AS slug FROM ec_posts WHERE deleted_at IS NULL AND magnet IS NOT NULL AND magnet <> ''",
).map((r) => r.slug);

const options = magnets.map((m) => ({
  value: m.slug,
  label: m.status === "published" ? m.title || m.slug : `${m.title || m.slug} (draft)`,
}));

// Keep orphaned selections selectable rather than silently clearing them.
for (const slug of inUse) {
  if (!options.some((o) => o.value === slug)) {
    options.push({ value: slug, label: `${slug} (missing)` });
  }
}

d1(
  `UPDATE _emdash_fields SET options=${q(JSON.stringify(options))} ` +
    `WHERE slug='magnet' AND collection_id=(SELECT id FROM _emdash_collections WHERE slug='posts');`,
);

console.log(
  options.length
    ? `synced ${options.length} magnet option(s): ${options.map((o) => o.value).join(", ")}`
    : "no magnets yet — the dropdown will be empty until one is created",
);
