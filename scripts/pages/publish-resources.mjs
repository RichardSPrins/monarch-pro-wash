#!/usr/bin/env node
/**
 * Publish the four resource pages: /resources, /glossary, /faqs and
 * /service-areas.
 *
 * All four are ungated. Nothing asks for an email, including the three guides,
 * which link straight to the PDF. The magnet forms inside blog articles still
 * capture, so the offer exists in both shapes: open here where someone is
 * browsing, gated there where they are already reading about the subject.
 *
 * Long-form copy lives in the sibling .html files so it can be edited as prose
 * and republished. Re-running updates in place.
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
const html = (f) => readFileSync(join(HERE, f), "utf8");

/** Closing CTA. Kept identical across the four so they read as one set. */
const cta = (heading, sub) => ({
  type: "cta:statement", theme: "inverse",
  data: {
    eyebrow: { text: "Ready when you are", variant: "primary" },
    heading, subheading: sub,
    ctas: [
      { label: "Get My Free Quote", href: "/contact", variant: "primary" },
      { label: "Try the Instant Estimator", href: "/estimate", variant: "secondary" },
    ],
    showPhone: true,
  },
});

const hero = (eyebrow, heading, sub) => ({
  type: "hero:minimal", theme: "default",
  data: { eyebrow: { text: eyebrow, variant: "primary" }, heading, subheading: sub },
});

const prose = (body, theme = "alt") => ({
  type: "content:rich-text", theme, data: { body, width: "wide", align: "left" },
});

const PAGES = [
  {
    slug: "resources",
    title: "Resources",
    sections: [
      hero("Resources", "Free Tools and Guides",
        "Everything we know about keeping a Boise exterior clean, free and with nothing to sign up for."),
      prose(html("resources.html")),
      cta("Know what you need? Let's get you a price.",
        "A clear quote in writing, and the owner doing the work. New customers get 10% off their first service."),
    ],
  },
  {
    slug: "glossary",
    title: "Exterior Cleaning Glossary",
    sections: [
      hero("Resources", "Exterior Cleaning Glossary",
        "Plain definitions for the words that turn up on quotes, estimates and inspection reports."),
      prose(html("glossary.html")),
      cta("Still not sure what your property needs?",
        "Tell us what you are looking at and we will tell you straight, including when the answer is that it does not need doing."),
    ],
  },
  {
    slug: "faqs",
    title: "Frequently Asked Questions",
    sections: [
      hero("Resources", "Frequently Asked Questions",
        "Insurance, pricing, plants and pets, and how quickly you will hear back."),
      // No `service` key, so this renders the general FAQs rather than the
      // town-and-service ones that belong on their own pages.
      { type: "faqs:accordion", theme: "alt",
        data: { eyebrow: { text: "Common questions", variant: "primary" }, heading: "The questions we get most" } },
      prose(html("faqs-tail.html"), "default"),
      cta("Ask us anything else.",
        "There is no charge for a question and no obligation attached to the answer."),
    ],
  },
  {
    slug: "service-areas",
    title: "Service Areas",
    sections: [
      hero("Resources", "Where We Work",
        "Based in Boise, working across the valley. Here is the coverage, and what to do if you are just outside it."),
      { type: "service-areas:map-split", theme: "default",
        data: {
          eyebrow: { text: "Areas we serve", variant: "primary" },
          heading: "Serving Boise and the valley",
          body: "Monarch is based in Boise and covers the Treasure Valley, from Meridian and Eagle out to Nampa, Caldwell and Kuna.",
          coverageNote: "Outside those towns? Ask anyway. If we are already working nearby that week, we can usually fit you in.",
          featuredOnly: false,
        } },
      prose(html("service-areas.html")),
      cta("Work out what it costs where you are.",
        "The estimator takes a minute and the quote that follows is in writing."),
    ],
  },
];

const sql = [];
for (const p of PAGES) {
  const secs = JSON.stringify(p.sections);
  const id = ulid();
  // The UPDATE deliberately ignores deleted_at and clears it. /service-areas
  // existed as a row soft-deleted back in August, and the unique constraint is
  // on (slug, locale) regardless of deletion, so guarding the INSERT on
  // `deleted_at IS NULL` let the guard pass and the insert then fail. Restoring
  // the row is also what is wanted here: the page is being published.
  sql.push(
    `UPDATE ec_pages SET title=${q(p.title)}, sections=${q(secs)}, status='published', ` +
      `deleted_at=NULL, published_at=COALESCE(published_at, datetime('now')), ` +
      `updated_at=datetime('now') WHERE slug=${q(p.slug)};`,
  );
  sql.push(
    `INSERT INTO ec_pages (id, slug, status, created_at, updated_at, published_at, version, locale, translation_group, title, sections) ` +
      `SELECT ${q(id)}, ${q(p.slug)}, 'published', datetime('now'), datetime('now'), datetime('now'), 1, 'en', ${q(id)}, ${q(p.title)}, ${q(secs)} ` +
      `WHERE NOT EXISTS (SELECT 1 FROM ec_pages WHERE slug=${q(p.slug)});`,
  );
}

// Executed one statement at a time rather than through --file. The file path
// uses D1's /import endpoint, which has been returning D1_RESET_DO and
// intermittent auth errors on this database while --command works fine.
for (const stmt of sql) {
  try {
    execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--command", stmt],
      { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
  } catch (e) {
    console.error("FAIL " + stmt.slice(0, 80) + "\n" + String(e.stderr || e.message).slice(0, 300));
    process.exit(1);
  }
}
console.log("published: " + PAGES.map((p) => "/" + p.slug).join(", "));
