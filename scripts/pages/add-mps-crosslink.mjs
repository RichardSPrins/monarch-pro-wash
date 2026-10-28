#!/usr/bin/env node
/**
 * Put a quiet pointer to the Monarch Property Services capability sheet on the
 * two service pages where that audience actually lands.
 *
 * Graffiti removal and post-construction cleanup are the commercial-leaning
 * pages: a property manager, asset manager or REO agent searching for either is
 * exactly the reader the sheet is written for. The homepage and the nav are
 * deliberately left alone, because a homeowner seeing "Property Services"
 * learns nothing useful and that attention was needed for the quote form.
 *
 * Inserted before the closing cta:banner, so it never interrupts the pitch and
 * only reaches someone who read to the bottom.
 *
 * Idempotent: a page that already has the callout is skipped.
 */
import { execFileSync } from "node:child_process";

const DB = "monarch-pro-wash-db";
const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

const CALLOUT = {
  type: "content:callout",
  theme: "muted",
  data: {
    eyebrow: { text: "For property managers", variant: "primary" },
    heading: "Managing vacant, foreclosed or rental property?",
    body: "Monarch Property Services handles turnovers, trash-outs and cleanouts across the valley, with photo documentation and clean invoicing. Same owner, same insurance, one vendor for the whole property.",
    cta: { label: "See the capability sheet", href: "/property-services", variant: "secondary" },
  },
};

const d1 = (sql) => {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
};

const SLUGS = ["svc-graffiti-removal", "svc-post-construction-cleanup"];

for (const slug of SLUGS) {
  const [row] = d1(`SELECT sections FROM ec_pages WHERE slug=${q(slug)} AND deleted_at IS NULL`);
  if (!row) { console.error(`skip ${slug}: not found`); continue; }

  const secs = JSON.parse(row.sections);
  if (secs.some((s) => s.data?.cta?.href === "/property-services")) {
    console.log(`skip ${slug}: already linked`);
    continue;
  }

  // Before the closing CTA if there is one, otherwise at the end.
  const at = secs.findIndex((s) => String(s.type).startsWith("cta:"));
  secs.splice(at === -1 ? secs.length : at, 0, CALLOUT);

  d1(
    `UPDATE ec_pages SET sections=${q(JSON.stringify(secs))}, updated_at=datetime('now') ` +
      `WHERE slug=${q(slug)} AND deleted_at IS NULL;`,
  );
  console.log(`ok   ${slug}: callout inserted at ${at === -1 ? secs.length - 1 : at}`);
}
