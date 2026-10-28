#!/usr/bin/env node
/**
 * Publish /maintenance-plans, and connect the five FAQs that already promise
 * member benefits to somewhere they can actually be acted on.
 *
 * Four service FAQs and one general FAQ have been telling visitors that
 * "maintenance plan members get priority scheduling" with nothing to click.
 * This closes that loop.
 *
 * NO PRICES, per the standing site rule. That rule is also why the page could
 * be written before the Zolato price book is final: plan cost is quoted per
 * property, the same way every other price on this site is.
 *
 * SPRINKLER CARE carries an explicit "from spring 2027" on the page. The
 * service is parked in launchScope, and listing a fall blowout without a date
 * would take bookings this autumn that cannot be delivered.
 *
 * Solar is left off entirely until the pure-water setup exists.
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
const d1 = (sql) => {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
};

const CTAS = [
  { label: "Get a Plan Quote", href: "/contact", variant: "primary" },
  { label: "Call (458) 209-7735", href: "tel:+14582097735", variant: "secondary" },
];

const sections = [
  { type: "hero:minimal", theme: "default", data: {
    eyebrow: { text: "Maintenance plans", variant: "primary" },
    heading: "Exterior Maintenance Plans in Boise and the Treasure Valley",
    subheading: "Pick the services your property needs and how often. We schedule the visits, you pay one simple monthly amount, and your home stays clean all year without you having to remember to call.",
    ctas: CTAS,
  } },
  { type: "process:horizontal", theme: "alt", data: {
    eyebrow: { text: "How it works", variant: "primary" },
    heading: "Three steps, then it runs itself",
    steps: [
      { title: "Pick your services and how often", body: "Windows, house wash, gutters, driveway and more, each on the schedule that fits your property." },
      { title: "We set the schedule", body: "Visits are booked through the season and you get a reminder before each one. No calling around in spring." },
      { title: "One monthly payment", body: "Your plan cost is spread evenly over 12 months on the card you choose, including the quiet winter months." },
    ],
  } },
  { type: "content:rich-text", theme: "default", data: {
    body: readFileSync(join(HERE, "maintenance-plans.html"), "utf8"), width: "wide", align: "left",
  } },
  { type: "content:callout", theme: "muted", data: {
    eyebrow: { text: "Not ready for a plan?", variant: "primary" },
    heading: "Prepay and save",
    body: "When we finish a job you can prepay for your next visits at a discount, all on the same invoice. It is an easy way to lock in your spring and fall visits without committing to a plan.",
    cta: { label: "Ask about prepaying", href: "/contact", variant: "secondary" },
  } },
  { type: "faqs:accordion", theme: "alt", data: {
    eyebrow: { text: "Plan questions", variant: "primary" },
    heading: "What people ask before joining",
    service: "maintenance-plans",
  } },
  { type: "cta:statement", theme: "inverse", data: {
    eyebrow: { text: "Ready when you are", variant: "primary" },
    heading: "Stop Remembering. Start Maintaining.",
    subheading: "Tell us what your property needs and we will put together a plan, with the full monthly amount up front.",
    ctas: CTAS,
    showPhone: true,
  } },
];

const FAQS = [
  ["How is my plan price set?",
   "Every property is different, so we quote your plan based on your home: its size, the number of windows, the length of gutter, and the services you choose. You will see the full monthly amount and exactly what each visit includes before you sign up."],
  ["Can I combine services on one plan?",
   "Yes. Services that happen on the same schedule can be combined, like the Home Care Plan with house washing, windows, and gutters each spring and fall. Services on different schedules, like quarterly windows and a yearly house wash, can each have their own plan, and we will coordinate the visits."],
  ["Why do I pay in the winter when there are no visits?",
   "Your plan's yearly cost is spread evenly across 12 months so your payment stays the same all year, instead of a large bill in spring. Most visits happen March through November, when exterior cleaning works best in the Treasure Valley."],
  ["What happens if the weather pushes back a visit?",
   "We reschedule to the next good day and let you know. Rain, wind, and freezing temperatures can move a visit, but they do not cost you one."],
  ["Can I cancel?",
   "Yes. Residential plans run for 12 months. If you cancel early, we compare the visits you have received to what you have paid and settle the difference, so you never pay more than you would have without a plan. Business plans are month to month."],
  ["What if I sell my home?",
   "You can transfer the plan to the new owner or cancel it."],
  ["Is the plan agreement in writing?",
   "Yes. You will review and sign a short plan agreement when you join, and get a signed copy by email."],
];

// ---- page ------------------------------------------------------------------
const secs = JSON.stringify(sections);
const pid = ulid();
d1(`UPDATE ec_pages SET title='Maintenance Plans', sections=${q(secs)}, status='published', deleted_at=NULL, ` +
   `published_at=COALESCE(published_at, datetime('now')), updated_at=datetime('now') WHERE slug='maintenance-plans';`);
d1(`INSERT INTO ec_pages (id, slug, status, created_at, updated_at, published_at, version, locale, translation_group, title, sections) ` +
   `SELECT ${q(pid)}, 'maintenance-plans', 'published', datetime('now'), datetime('now'), datetime('now'), 1, 'en', ${q(pid)}, 'Maintenance Plans', ${q(secs)} ` +
   `WHERE NOT EXISTS (SELECT 1 FROM ec_pages WHERE slug='maintenance-plans');`);
console.log("ok   /maintenance-plans");

// ---- taxonomy term + FAQs ---------------------------------------------------
const tid = ulid();
d1(`INSERT INTO taxonomies (id, name, slug, label, parent_id, data, locale, translation_group) ` +
   `SELECT ${q(tid)}, 'topics', 'maintenance-plans', 'Maintenance Plans', NULL, NULL, 'en', ${q(tid)} ` +
   `WHERE NOT EXISTS (SELECT 1 FROM taxonomies WHERE name='topics' AND slug='maintenance-plans');`);
const [term] = d1("SELECT id FROM taxonomies WHERE name='topics' AND slug='maintenance-plans'");

FAQS.forEach(([question, answer], i) => {
  const [dupe] = d1(`SELECT id FROM ec_faqs WHERE deleted_at IS NULL AND question=${q(question)}`);
  if (dupe) { console.log(`skip faq: ${question.slice(0, 44)}`); return; }
  const id = ulid();
  d1(`INSERT INTO ec_faqs (id, slug, status, created_at, updated_at, published_at, version, locale, translation_group, question, answer, "order") ` +
     `VALUES (${q(id)}, ${q(id.toLowerCase())}, 'published', datetime('now'), datetime('now'), datetime('now'), 1, 'en', ${q(id)}, ${q(question)}, ${q(answer)}, ${i + 1});`);
  d1(`INSERT INTO content_taxonomies (collection, entry_id, taxonomy_id) VALUES ('faqs', ${q(id)}, ${q(term.id)});`);
  console.log(`ok   faq: ${question.slice(0, 48)}`);
});

// ---- link the FAQs that already promise member benefits ---------------------
const LINK = ' <a href="/maintenance-plans">See the maintenance plans</a>.';
const promising = d1(
  `SELECT id, question, answer FROM ec_faqs WHERE deleted_at IS NULL ` +
    `AND (answer LIKE '%plan member%' OR question LIKE '%recurring or maintenance%')`,
);
for (const f of promising) {
  if (f.answer.includes("/maintenance-plans")) { console.log(`skip link: ${f.question.slice(0, 40)}`); continue; }
  d1(`UPDATE ec_faqs SET answer=${q(f.answer + LINK)}, updated_at=datetime('now') WHERE id=${q(f.id)};`);
  console.log(`ok   link: ${f.question.slice(0, 48)}`);
}
