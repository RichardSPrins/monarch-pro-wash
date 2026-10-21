#!/usr/bin/env node
/**
 * Create the first three Lead Magnet entries from PDFs already in the media
 * library.
 *
 * Created as DRAFTS. A magnet only renders once published, so this stages them
 * for review rather than putting three new downloads on the live site.
 *
 * The `file` column holds the object shape the admin's media picker writes, not
 * a URL string, because the field is type `file`:
 *
 *   { id, provider: "local", filename, mimeType, size, meta: { storageKey } }
 *
 * `meta.storageKey` is the part that matters. mediaUrl() in src/lib/content.ts
 * turns it into /_emdash/api/media/file/<key>, which is publicly readable with
 * no auth (verified: 200 application/pdf). The media row's `id` is NOT a valid
 * path there and 404s, so do not be tempted to use it.
 *
 * Idempotent: an existing slug is skipped rather than duplicated.
 *
 *   node scripts/seed-magnets.mjs            # print the SQL
 *   node scripts/seed-magnets.mjs --apply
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

const file = (id, filename, size, storageKey) =>
  JSON.stringify({ id, provider: "local", filename, mimeType: "application/pdf", size, meta: { storageKey } });

const MAGNETS = [
  {
    slug: "surface-safety-cheat-sheet",
    title: "Surface Safety Cheat Sheet",
    description:
      "One page that tells you which surfaces take pressure, which need a soft wash, and what happens when you get it the wrong way round.",
    bullets: [
      "Eight common surfaces, with the right method for each",
      "The mistakes that strip shingle granules and split siding seams",
      "Why hard-water spots need treating rather than scrubbing",
      "Prints on one page, and still reads in black and white",
    ],
    cta_label: "Send me the cheat sheet",
    success_body:
      "Your copy is downloading now. If it does not start on its own, use the link below.",
    variant: "card",
    theme: "brand-secondary",
    file: file("01M5G2A5JJ2W628JZAH1MWQ5A5", "Pressure wash surface safety cheat sheet.pdf", 1991829, "01M5G2A44K5783X63KG41HM1D1.pdf"),
  },
  {
    slug: "before-you-hire-exterior-cleaner",
    title: "Before You Hire an Exterior Cleaner",
    description:
      "Seven questions worth asking any exterior cleaning company, and five signs you should keep looking.",
    bullets: [
      "The insurance question, and what a straight answer sounds like",
      "How to spot one pressure setting being used on everything",
      "What a written price should actually say before work starts",
      "Five red flags, including the bid that lands far below everyone else",
    ],
    cta_label: "Send me the questions",
    success_body:
      "Your copy is downloading now. Ask us the same seven questions when you call.",
    variant: "card",
    theme: "primary",
    file: file("01M5G2BAYKM92WHR88320XFPSJ", "Before You Hire an Exterior Cleaner.pdf", 1262741, "01M5G2B9VK7J81TBSFHKY840MA.pdf"),
  },
  {
    slug: "quote-ready-checklist",
    title: "Quote-Ready Checklist",
    description:
      "Eight things to note before you call for a quote. Five minutes of prep makes the number you get back faster and more accurate.",
    bullets: [
      "What to measure, and how rough is good enough",
      "The access details that quietly change a job",
      "Which problem spots are worth photographing first",
      "Room to write it all down, ready for the call",
    ],
    cta_label: "Send me the checklist",
    success_body:
      "Your copy is downloading now. Fill it in before you call and the quote comes back quicker.",
    variant: "card",
    theme: "brand-secondary",
    file: file("01M5G28HD7KTVHYS4F0ZTTCJ7Z", "Quote-Ready Checklist.pdf", 1250169, "01M5G28FTEGYJEGJN2YH15RACQ.pdf"),
  },
];

const sql = MAGNETS.map((m) => {
  const id = ulid();
  return (
    `INSERT INTO ec_magnets (id, slug, status, created_at, updated_at, version, locale, translation_group, ` +
    `title, kind, description, bullets, file, cta_label, image, success_body, variant, theme) ` +
    `SELECT ${q(id)}, ${q(m.slug)}, 'draft', datetime('now'), datetime('now'), 1, 'en', ${q(id)}, ` +
    `${q(m.title)}, 'download', ${q(m.description)}, ${q(m.bullets.join("\n"))}, ${q(m.file)}, ` +
    `${q(m.cta_label)}, NULL, ${q(m.success_body)}, ${q(m.variant)}, ${q(m.theme)} ` +
    `WHERE NOT EXISTS (SELECT 1 FROM ec_magnets WHERE slug = ${q(m.slug)});`
  );
});

const out = sql.join("\n");
console.log(out);
if (!APPLY) { console.log("\n(dry run. re-run with --apply)"); process.exit(0); }

const f = "/tmp/seed-magnets.sql";
writeFileSync(f, out);
execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--file", f, "-y"], {
  stdio: ["ignore", "ignore", "pipe"], encoding: "utf8",
});
console.log(`\napplied ${MAGNETS.length} magnet(s) as DRAFT`);
