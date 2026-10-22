#!/usr/bin/env node
/**
 * A page per free guide, at /resources/<slug>.
 *
 * WHY THESE EXIST. The hub linked straight at the PDFs. A same-origin file
 * fetch is not a page view and fires no event, so every download was invisible
 * and "is the ungated version working" could not be answered either way. A page
 * per guide gives a real page view, a tracked download click (see the handler
 * in Analytics.astro), something linkable that is not a PDF, and room to say
 * what is in the thing before someone commits to opening it.
 *
 * SLUGS ARE FLAT, `guide-<name>`, not `resources/<name>`. The content lookup
 * does not resolve a slug containing a slash: the row exists and getPage still
 * returns null. src/pages/resources/[slug].astro re-adds the prefix, and
 * [...slug].astro excludes it, the same way `svc-` and `sia-` pages already
 * work here. So the page lives at /resources/<name> and nowhere else.
 *
 * NO EMAIL CAPTURE HERE, deliberately. Outbound email cannot send yet: SPF
 * authorises Zoho only and DMARC is p=reject with strict alignment, so "we will
 * email you more" would be a promise with no mechanism behind it. The capture
 * stays in the blog articles, where the magnet form posts to a CRM that does
 * work. Revisit once the sending domain is sorted (see docs/lead-capture.md).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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

const GUIDES = [
  {
    slug: "guide-surface-safety-cheat-sheet",
    title: "Surface Safety Cheat Sheet",
    sub: "Which surfaces take pressure, which need a soft wash, and what happens when you get it the wrong way round.",
    file: "/_emdash/api/media/file/01M5G2A44K5783X63KG41HM1D1.pdf",
    body: "surface-safety-cheat-sheet.html",
  },
  {
    slug: "guide-before-you-hire",
    title: "Before You Hire an Exterior Cleaner",
    sub: "Seven questions worth asking any company, and five signs you should keep looking.",
    file: "/_emdash/api/media/file/01M5G2B9VK7J81TBSFHKY840MA.pdf",
    body: "before-you-hire.html",
  },
  {
    slug: "guide-quote-ready-checklist",
    title: "Quote-Ready Checklist",
    sub: "Eight things to note before you call, so the number you get back is faster and more accurate.",
    file: "/_emdash/api/media/file/01M5G28FTEGYJEGJN2YH15RACQ.pdf",
    body: "quote-ready-checklist.html",
  },
];

const sql = [];
for (const g of GUIDES) {
  const sections = JSON.stringify([
    { type: "hero:minimal", theme: "default",
      data: { eyebrow: { text: "Free guide", variant: "primary" }, heading: g.title, subheading: g.sub } },
    // Download first. Someone who arrived to get the file should not have to
    // read an essay to find it.
    { type: "cta:statement", theme: "brand-secondary",
      data: {
        eyebrow: { text: "Free, no email required", variant: "primary" },
        heading: "Get the PDF",
        subheading: "One page. Print it, keep it, send it to a neighbour.",
        ctas: [
          { label: `Download ${g.title}`, href: g.file, variant: "primary" },
          { label: "Browse all resources", href: "/resources", variant: "secondary" },
        ],
      } },
    { type: "content:rich-text", theme: "alt",
      data: { body: readFileSync(join(HERE, "guides", g.body), "utf8"), width: "wide", align: "left" } },
    { type: "cta:statement", theme: "inverse",
      data: {
        eyebrow: { text: "Ready when you are", variant: "primary" },
        heading: "Want us to handle it instead?",
        subheading: "A clear quote in writing, and the owner doing the work. New customers get 10% off their first service.",
        ctas: [
          { label: "Get My Free Quote", href: "/contact", variant: "primary" },
          { label: "Try the Instant Estimator", href: "/estimate", variant: "secondary" },
        ],
        showPhone: true,
      } },
  ]);
  const id = ulid();
  sql.push(
    `UPDATE ec_pages SET title=${q(g.title)}, sections=${q(sections)}, status='published', ` +
      `deleted_at=NULL, published_at=COALESCE(published_at, datetime('now')), ` +
      `updated_at=datetime('now') WHERE slug=${q(g.slug)};`,
  );
  sql.push(
    `INSERT INTO ec_pages (id, slug, status, created_at, updated_at, published_at, version, locale, translation_group, title, sections) ` +
      `SELECT ${q(id)}, ${q(g.slug)}, 'published', datetime('now'), datetime('now'), datetime('now'), 1, 'en', ${q(id)}, ${q(g.title)}, ${q(sections)} ` +
      `WHERE NOT EXISTS (SELECT 1 FROM ec_pages WHERE slug=${q(g.slug)});`,
  );
}

for (const stmt of sql) {
  try {
    execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--command", stmt],
      { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
  } catch (e) {
    console.error("FAIL " + stmt.slice(0, 80) + "\n" + String(e.stderr || e.message).slice(0, 300));
    process.exit(1);
  }
}
console.log("published: " + GUIDES.map((g) => "/resources/" + g.slug.replace(/^guide-/, "")).join(", "));
