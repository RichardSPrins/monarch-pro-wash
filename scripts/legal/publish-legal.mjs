#!/usr/bin/env node
/**
 * Publish /terms and /privacy, and put them in the footer's legal row.
 *
 * The content lives in terms.html and privacy.html beside this script rather
 * than inline, because legal text gets reviewed and edited as prose. Re-running
 * this updates the pages in place from those files.
 *
 * The footer renders its legal row from a menu named `footer-legal`
 * (getFooterNav in src/lib/utils.ts). That menu did not exist, which is why the
 * row has always been empty. It is created here.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DB = "monarch-pro-wash-db";
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const ulid = () => {
  let t = Date.now(), s = "";
  for (let i = 9; i >= 0; i--) { s = B32[t % 32] + s; t = Math.floor(t / 32); }
  for (let i = 0; i < 16; i++) s += B32[Math.floor(Math.random() * 32)];
  return s;
};
const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

const PAGES = [
  {
    slug: "terms",
    title: "Terms and Conditions",
    file: "terms.html",
    eyebrow: "Legal",
    heading: "Terms and Conditions",
    sub: "The terms that apply to work we carry out and to your use of this site.",
    // Meta description is derived from the hero subheading by seoText.ts.
    desc: "Terms and conditions for exterior cleaning work carried out by Monarch Property Services, LLC, operating as Monarch Pro Wash in Boise, Idaho.",
  },
  {
    slug: "privacy",
    title: "Privacy Policy",
    file: "privacy.html",
    eyebrow: "Legal",
    heading: "Privacy Policy",
    sub: "What we collect through this site, why, and what you can do about it.",
    // Meta description is derived from the hero subheading by seoText.ts.
    desc: "How Monarch Pro Wash collects, uses and protects personal information submitted through this website.",
  },
];

const sql = [];
for (const p of PAGES) {
  const body = readFileSync(join(HERE, p.file), "utf8");
  const sections = JSON.stringify([
    { type: "hero:minimal", theme: "default",
      data: { eyebrow: { text: p.eyebrow, variant: "primary" }, heading: p.heading, subheading: p.sub } },
    { type: "content:rich-text", theme: "alt",
      data: { body, width: "wide", align: "left" } },
  ]);
  const id = ulid();
  // Update if it exists, insert if not. Two statements, no upsert, because the
  // table has no unique constraint on slug to conflict against.
  sql.push(
    `UPDATE ec_pages SET title=${q(p.title)}, sections=${q(sections)}, ` +
      `status='published', updated_at=datetime('now') WHERE slug=${q(p.slug)} AND deleted_at IS NULL;`,
  );
  sql.push(
    `INSERT INTO ec_pages (id, slug, status, created_at, updated_at, published_at, version, locale, translation_group, title, sections) ` +
      `SELECT ${q(id)}, ${q(p.slug)}, 'published', datetime('now'), datetime('now'), datetime('now'), 1, 'en', ${q(id)}, ` +
      `${q(p.title)}, ${q(sections)} ` +
      `WHERE NOT EXISTS (SELECT 1 FROM ec_pages WHERE slug=${q(p.slug)} AND deleted_at IS NULL);`,
  );
}

// The footer-legal menu, and its two links.
const menuId = ulid();
sql.push(
  `INSERT INTO _emdash_menus (id, name, label, created_at, updated_at, locale, translation_group) ` +
    `SELECT ${q(menuId)}, 'footer-legal', 'Footer Legal', datetime('now'), datetime('now'), 'en', ${q(menuId)} ` +
    `WHERE NOT EXISTS (SELECT 1 FROM _emdash_menus WHERE name='footer-legal');`,
);
[["Privacy Policy", "/privacy", 0], ["Terms and Conditions", "/terms", 1], ["Cookie Settings", "#cookie-settings", 2]].forEach(([label, url, order]) => {
  const itemId = ulid();
  sql.push(
    `INSERT INTO _emdash_menu_items (id, menu_id, parent_id, sort_order, type, custom_url, label, created_at, locale, translation_group) ` +
      `SELECT ${q(itemId)}, (SELECT id FROM _emdash_menus WHERE name='footer-legal'), NULL, ${order}, 'custom', ${q(url)}, ${q(label)}, datetime('now'), 'en', ${q(itemId)} ` +
      `WHERE NOT EXISTS (SELECT 1 FROM _emdash_menu_items WHERE custom_url=${q(url)} ` +
      `AND menu_id=(SELECT id FROM _emdash_menus WHERE name='footer-legal'));`,
  );
});

const f = "/tmp/publish-legal.sql";
writeFileSync(f, sql.join("\n"));
execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--file", f, "-y"], {
  stdio: ["ignore", "ignore", "pipe"], encoding: "utf8",
});
console.log(`published ${PAGES.map((p) => "/" + p.slug).join(", ")} and the footer-legal menu`);
