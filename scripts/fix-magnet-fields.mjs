#!/usr/bin/env node
/**
 * Give the Lead Magnet editor real controls instead of nine bare text boxes.
 *
 * WHY THIS LOOKS THE WAY IT DOES. The EmDash admin renders an entry form by
 * switching on `field.kind` (FieldRenderer in @emdash-cms/admin). Three facts
 * fall out of reading that switch, and they decide everything below:
 *
 *   1. There is NO help-text channel. The renderer passes `label` and nothing
 *      else; the only `description` in the whole switch is hardcoded for a
 *      field literally named `featured_image`. So the label is the only place
 *      guidance can go, which is why the labels here read like instructions.
 *      The full reference lives in docs/lead-magnets.md.
 *   2. `reference` HAS NO CASE. It falls through to `default:` -> a plain
 *      Input. That is why `posts.magnet` still showed a text box after being
 *      converted to a reference field. `select` is the only dropdown the admin
 *      renders, and it reads `field.options` as [{value,label}] - NOT the
 *      `validation.allowedValues` this collection was first built with, which
 *      the entry form ignores entirely.
 *   3. `file` and `image` get real media-library pickers. That is a bigger win
 *      than any amount of helper text: the file field stops being "paste a URL
 *      you got from somewhere else" and becomes "choose the PDF you uploaded".
 *
 * Both picker kinds store a JSON object in a TEXT column rather than a string,
 * so src/lib/content.ts resolves either shape.
 *
 *   node scripts/fix-magnet-fields.mjs            # print the SQL
 *   node scripts/fix-magnet-fields.mjs --apply
 */
import { execFileSync } from "node:child_process";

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
const opts = (pairs) => JSON.stringify(pairs.map(([value, label]) => ({ value, label })));

/**
 * Labels double as the help text, so each one names the field and then says
 * what belongs in it. Kept to one line: the admin renders them inline.
 */
const MAGNET_FIELDS = [
  { slug: "title", type: "string",
    label: 'Title — the offer itself, e.g. "Boise Seasonal Exterior Care Calendar"' },
  { slug: "kind", type: "select",
    label: "Offer type — a download hands over a file, a reminder just signs them up",
    options: opts([["download", "Download (hands over a file)"], ["reminder", "Reminder signup (no file)"]]) },
  { slug: "description", type: "text",
    label: "What they get — one or two plain sentences, no hype" },
  { slug: "bullets", type: "text",
    label: "Bullet points — one per line, 3 to 5, each a concrete thing inside" },
  // `validation` is forwarded to the picker for file/image fields only, and
  // FileFieldRenderer reads allowedMimeTypes from it. The library is mostly
  // photographs, so filtering to documents makes "pick the PDF" a short list
  // instead of a hunt. Widen this if a magnet ever ships as something else.
  { slug: "file", type: "file",
    label: "Download file — pick the PDF from the media library (leave empty for a reminder signup)",
    validation: JSON.stringify({ allowedMimeTypes: [
      "application/pdf",
      "application/zip",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ] }) },
  { slug: "cta_label", type: "string",
    label: 'Button label — what the button says, e.g. "Send me the calendar"' },
  { slug: "image", type: "image",
    label: "Cover image — optional thumbnail, shown beside the copy in the card layout",
    validation: JSON.stringify({ allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"] }) },
  { slug: "success_body", type: "text",
    label: "Message after they submit — what they see once the email is captured" },
  { slug: "variant", type: "select", label: "Layout",
    options: opts([
      ["card", "Card — art beside the copy (default)"],
      ["banner", "Banner — full width, centred, no art"],
      ["compact", "Compact — tight, no art or bullets"],
    ]) },
  { slug: "theme", type: "select", label: "Colour",
    options: opts([
      ["brand-secondary", "Teal (default)"],
      ["primary", "Orange"],
      ["alt", "Light tint"],
      ["muted", "Muted"],
    ]) },
];

const sql = [];

// `kind` is new; the rest already exist and are being retyped.
sql.push(`ALTER TABLE ec_magnets ADD COLUMN kind TEXT;`);
sql.push(
  `INSERT INTO _emdash_fields (id, collection_id, slug, label, type, column_type, required, "unique", default_value, validation, widget, options, sort_order, created_at, searchable, translatable) ` +
    `SELECT ${q(ulid())}, id, 'kind', ${q(MAGNET_FIELDS[1].label)}, 'select', 'TEXT', 0, 0, NULL, NULL, NULL, ${q(MAGNET_FIELDS[1].options)}, 1, datetime('now'), 0, 1 ` +
    `FROM _emdash_collections WHERE slug='magnets';`,
);

MAGNET_FIELDS.forEach((f, i) => {
  sql.push(
    `UPDATE _emdash_fields SET label=${q(f.label)}, type=${q(f.type)}, ` +
      `options=${f.options ? q(f.options) : "NULL"}, ` +
      `validation=${f.validation ? q(f.validation) : "NULL"}, sort_order=${i} ` +
      `WHERE slug=${q(f.slug)} AND collection_id=(SELECT id FROM _emdash_collections WHERE slug='magnets');`,
  );
});

// posts.magnet: reference -> select. Options are synced from the magnets
// collection by scripts/sync-magnet-options.mjs; this only fixes the type.
sql.push(
  `UPDATE _emdash_fields SET type='select', label='Lead magnet — the offer shown inside this article', options='[]' ` +
    `WHERE slug='magnet' AND collection_id=(SELECT id FROM _emdash_collections WHERE slug='posts');`,
);

console.log(sql.join("\n"));
if (!APPLY) { console.log("\n(dry run. re-run with --apply)"); process.exit(0); }

for (const stmt of sql) {
  try {
    execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--command", stmt], {
      stdio: ["ignore", "ignore", "pipe"], encoding: "utf8",
    });
    console.log("ok   " + stmt.slice(0, 72));
  } catch (e) {
    const msg = String(e.stderr || e.message);
    if (/duplicate column|already exists|UNIQUE constraint/i.test(msg)) {
      console.log("skip " + stmt.slice(0, 72) + "  (already present)");
    } else {
      console.error("FAIL " + stmt.slice(0, 72) + "\n" + msg.slice(0, 400));
      process.exit(1);
    }
  }
}
console.log("\ndone");
