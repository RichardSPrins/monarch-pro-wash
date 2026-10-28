#!/usr/bin/env node
/**
 * FAQ half of the October 2026 copy update.
 *
 * FAQs are not inline on the page: a faqs:* section carries a `service` key and
 * the component pulls every ec_faqs row whose `topics` term matches. So an FAQ
 * change is a collection edit plus a taxonomy link, not a section edit.
 *
 * Screen repair appears here as a WINDOW CLEANING question rather than its own
 * service, per Richard on 2026-10-27: it is an add-on, not a line of business,
 * and screen-repair stays unpublished in launchScope.
 *
 * Idempotent: an existing question with the same text is updated, not doubled.
 */
import { execFileSync } from "node:child_process";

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

/** Rewrites of existing answers, matched on a distinctive part of the question. */
const REWRITES = [
  ["gutter-cleaning", "include, inside and out",
    "It covers clearing leaves, needles, and debris from the gutter channels by hand, flushing the downspouts so water actually drains, and bagging and hauling away everything we remove. We clean up the ground around the house before we leave. Brightening the gutter faces, clearing a fully clogged downspout, and small fixes like resealing a leaking seam are available in the same visit; we will point out anything we find."],
  ["window-cleaning", "inside of the windows",
    "Yes. Most of what dulls your view builds up on both sides, so exterior-only cleaning leaves half the job undone. Monarch cleans interior and exterior glass and wipes down the sills and screens. If your tracks are packed with dirt and dead bugs, ask about a deep track cleaning in the same visit. If there are rooms you would rather we skip, just point them out."],
  ["pressure-washing", "stay clean",
    "On bare concrete, dirt and algae start returning within a season because the surface is porous. The post-treatment we apply after every wash slows that down, and a once- or twice-a-year cleaning keeps most driveways and patios looking right in our climate. Sealing is the step that makes it last years rather than months. Maintenance plan members get it scheduled automatically."],
];

/** New questions, appended after the existing ones for that service. */
const ADDITIONS = [
  ["gutter-cleaning", "Can you clean gutters that have gutter guards?",
    "Yes. Guards keep most leaves out, but fine debris, needles, and seed pods still collect underneath and slowly clog the gutter. We remove the guards, clean the gutter and the guards, and put them back. Let us know you have guards when you ask for a quote."],
  ["gutter-cleaning", "Do you clean the roof too, or just the gutters?",
    "If leaves and needles are piled on the roof, cleaning only the gutters means they refill with the next wind. We can blow the roof debris off first, then clean the gutters, so the whole system starts clear."],
  ["gutter-cleaning", "Do you offer regular gutter cleaning?",
    "Yes. Most Treasure Valley homes do best with a spring and fall cleaning. Homes near cottonwoods, along the river and in older neighborhoods, often need a third visit in early summer when the cotton and seed pods drop. Maintenance plan members get priority scheduling before the fall rush."],

  ["soft-washing", "Are the soffits and eaves included?",
    "Yes. A house wash covers the walls, soffits, and fascia, plus a rinse of the gutter exteriors, doors, and light fixtures. Heavy black streaking on the gutter faces is a separate hand-cleaning step we can add in the same visit."],
  ["soft-washing", "How often should I have my house washed?",
    "Once a year keeps most Treasure Valley homes looking right. Homes with heavy shade, north-facing walls, or lots of trees often benefit from a spring and fall wash. Maintenance plan members get their washes scheduled automatically, with priority booking in spring."],

  ["roof-cleaning", "What kinds of roofs do you clean?",
    "We soft wash asphalt shingle and metal roofs. Tile and cedar shake roofs need a closer look first, because tile can crack underfoot and cedar needs a different treatment, so we assess those in person before quoting. Heavy moss that has built up over years may need to be removed by hand before treatment, and we will tell you if your roof needs it."],
  ["roof-cleaning", "Should I have my gutters cleaned at the same time?",
    "It is a good idea. Roof cleaning rinses algae, moss, and loose granules down into the gutters, and a clogged gutter will not carry that away. Cleaning the gutters right after the roof means the whole system is clear and draining when we leave, in a single visit."],

  ["pressure-washing", "Can you get oil stains and gum off concrete?",
    "Usually we can make a big difference. Oil and grease stains are treated with a degreaser that has to sit and work before the wash, and gum is removed spot by spot. Old oil stains that have soaked deep into the concrete may lighten rather than disappear completely, and we will tell you what to expect before we start."],
  ["pressure-washing", "Do you clean commercial sidewalks, entries, and dumpster pads?",
    "Yes. Storefront entries and sidewalks, dumpster pads, and drive-thru lanes can be cleaned once or on a regular schedule. Entry and sidewalk washing pairs well with storefront window cleaning, so both are handled in the same stop."],

  ["window-cleaning", "Do you offer regular storefront window cleaning?",
    "Yes. Storefronts can be on a weekly, every-other-week, or monthly route, so the glass customers see stays clean without you having to remember to call. Entry door glass and frames are included, and we can wash the entry and sidewalk in the same stop."],
  ["window-cleaning", "Can you clean second-story and hard-to-reach windows?",
    "Yes. Upper-story windows are cleaned from ladders or with water-fed poles from the ground, depending on the window. Let us know about high or unusual windows like skylights and large picture windows when you ask for a quote."],
  ["window-cleaning", "Do you offer regular window cleaning for homes?",
    "Yes. Many homeowners choose spring and fall, and some prefer quarterly or monthly. Maintenance plan members get their visits scheduled automatically and priority booking in the spring."],
  ["window-cleaning", "Can you fix patio and sliding door screens, or upgrade the mesh?",
    "Yes. Screen repair is an add-on to a window cleaning visit rather than a separate call-out. Sliding and patio door screens can be rescreened too. If you have pets that push through screens or rooms that bake in the afternoon sun, we can rescreen with pet-resistant or solar mesh instead of standard fiberglass."],
];

const termId = (slug) => {
  const [t] = d1(`SELECT id FROM taxonomies WHERE name='topics' AND slug=${q(slug)}`);
  return t?.id ?? null;
};

for (const [svc, match, answer] of REWRITES) {
  const rows = d1(
    `SELECT f.id, f.question FROM ec_faqs f ` +
      `JOIN content_taxonomies ct ON ct.entry_id=f.id AND ct.collection='faqs' ` +
      `JOIN taxonomies t ON t.id=ct.taxonomy_id AND t.name='topics' ` +
      `WHERE t.slug=${q(svc)} AND f.deleted_at IS NULL AND LOWER(f.question) LIKE ${q("%" + match.toLowerCase() + "%")}`,
  );
  if (!rows.length) { console.error(`MISS rewrite ${svc}: "${match}"`); continue; }
  for (const r of rows) {
    d1(`UPDATE ec_faqs SET answer=${q(answer)}, updated_at=datetime('now') WHERE id=${q(r.id)};`);
    console.log(`ok   rewrite ${svc}: ${r.question.slice(0, 54)}`);
  }
}

for (const [svc, question, answer] of ADDITIONS) {
  const tid = termId(svc);
  if (!tid) { console.error(`MISS term ${svc}`); continue; }
  const [dupe] = d1(`SELECT id FROM ec_faqs WHERE deleted_at IS NULL AND question=${q(question)}`);
  if (dupe) { console.log(`skip ${svc}: "${question.slice(0, 44)}" exists`); continue; }

  const [max] = d1(
    `SELECT COALESCE(MAX(f."order"), 0) m FROM ec_faqs f ` +
      `JOIN content_taxonomies ct ON ct.entry_id=f.id AND ct.collection='faqs' ` +
      `WHERE ct.taxonomy_id=${q(tid)} AND f.deleted_at IS NULL`,
  );
  const id = ulid();
  d1(
    `INSERT INTO ec_faqs (id, slug, status, created_at, updated_at, published_at, version, locale, translation_group, question, answer, "order") ` +
      `VALUES (${q(id)}, ${q(id.toLowerCase())}, 'published', datetime('now'), datetime('now'), datetime('now'), 1, 'en', ${q(id)}, ${q(question)}, ${q(answer)}, ${Number(max.m) + 1});`,
  );
  d1(`INSERT INTO content_taxonomies (collection, entry_id, taxonomy_id) VALUES ('faqs', ${q(id)}, ${q(tid)});`);
  console.log(`ok   add ${svc}: ${question.slice(0, 54)}`);
}
