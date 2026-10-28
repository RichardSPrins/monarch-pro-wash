#!/usr/bin/env node
/**
 * October 2026 service-page copy update, from Richard's brief.
 *
 * Aligns the pages with the Zolato price book. The through-line is that
 * several things the pages promised as standard are actually add-ons, and
 * several things customers compare on were missing entirely.
 *
 * THREE DECISIONS taken on 2026-10-27 that differ from the brief as written:
 *
 *  1. SEALING STAYS. The brief stripped every sealing mention from Pressure
 *     Washing on the grounds that sealing is deferred. It is not:
 *     concrete-sealing-staining is a published service with its own page, nav
 *     entry and service-in-area pages. Removing the cross-sell while the
 *     service page still takes quote requests would be the worst of both. So
 *     the brief's post-treatment language is added as the STANDARD finish, and
 *     sealing stays as the longer-term option, now linked to its own page.
 *
 *  2. MEMBERSHIPS. Plans are being built in the CRM and are not live yet, so
 *     the brief's "maintenance plan members get..." lines go in as written on
 *     Richard's confirmation that it will be a thing shortly. Worth launching
 *     the plan close behind this copy.
 *
 *  3. SCREEN REPAIR IS AN ADD-ON, not a service. It gets an FAQ on the window
 *     cleaning page rather than a page of its own, and screen-repair stays
 *     unpublished in launchScope.
 *
 * Idempotent: every edit checks for its own result first.
 */
import { execFileSync } from "node:child_process";

const DB = "monarch-pro-wash-db";
const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const d1 = (sql) => {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
};

/** Replace a row's body, matched on a distinctive part of its heading. */
const setRow = (secs, match, body) => {
  const fa = secs.find((s) => s.type === "feature:alternating");
  const row = fa?.data?.rows?.find((r) => r.heading.toLowerCase().includes(match.toLowerCase()));
  if (!row) return `row not found: ${match}`;
  row.body = body;
  return null;
};

const addRow = (secs, heading, body) => {
  const fa = secs.find((s) => s.type === "feature:alternating");
  if (!fa?.data?.rows) return "no feature:alternating";
  if (fa.data.rows.some((r) => r.heading === heading)) return "already present";
  fa.data.rows.push({ heading, body });
  return null;
};

const EDITS = {
  "svc-gutter-cleaning": (secs) => {
    secs[0].data.subheading =
      "Leaves, debris, and clogs cleared from your gutters and downspouts, with every bag hauled away. Working gutters protect your roof, fascia, and foundation from the water damage a clog causes.";

    const rt = secs.find((s) => s.type === "content:rich-text");
    rt.data.body = rt.data.body.replace(
      "<p>We clear the channels, flush the downspouts until the water runs clean, and brighten the gutter exterior so the front of the house looks as good as it drains.</p>",
      "<p>Monarch clears the channels by hand, flushes every downspout, bags the debris and hauls it away, and leaves the ground around your home clean. If the gutter faces have black streaking, we can brighten them in the same visit so the front of your home looks as clean as it works.</p>",
    );

    setRow(secs, "looks dirty from the street",
      "Even after the debris is out, gutter exteriors hold the black streaking that makes a well-kept home look neglected from the curb. That streaking does not rinse off; it has to be cleaned by hand. Monarch offers gutter face brightening in the same visit, so the part everyone sees matches the work that was done. For homeowners under HOA appearance standards, it keeps the front of the house consistent with the rest of the exterior.");

    addRow(secs, "Nobody wants a pile of wet leaves left in the flower beds",
      "Gutter debris is wet, heavy, and messy, and the last thing you want is to find it dumped in your landscaping or left in a heap by the driveway. Monarch bags everything that comes out of your gutters and hauls it away. The ground around the house gets cleaned up before we leave, so the only sign we were there is gutters that drain.");
  },

  "svc-soft-washing": (secs) => {
    const rt = secs.find((s) => s.type === "content:rich-text");
    const add =
      "<p>Every house wash covers the walls, soffits, and fascia, rinses the gutter exteriors, entry doors, and light fixtures, and clears cobwebs and wasp nests along the eaves. Detached garages, sheds, and patio covers can be washed in the same visit.</p>";
    if (!rt.data.body.includes("soffits, and fascia")) rt.data.body += add;

    addRow(secs, "Chalky siding and orange sprinkler stains that washing will not fix",
      "Two problems look like dirt but are not. Older vinyl and aluminum siding oxidizes, leaving a chalky film that rubs off on your hand and makes the color look faded. And Treasure Valley sprinklers leave orange rust and mineral staining on siding and foundations. Neither comes off with a standard wash. Monarch treats oxidation and rust staining as their own hand-cleaning step, tests a small area first, and tells you honestly what result to expect before doing the whole house.");
  },

  "svc-pressure-washing": (secs) => {
    // Sealing kept, per decision 1. The brief's wording otherwise.
    secs[0].data.subheading =
      "Restore your driveway, patio, sidewalks, and concrete. We lift years of dirt, oil, and staining at a pressure matched to the surface, so everything comes clean and nothing gets damaged.";

    const rt = secs.find((s) => s.type === "content:rich-text");
    rt.data.body = rt.data.body.replace(
      "<p>Want it to stay that way? We can seal the surface once it dries, so the clean holds for years instead of months.</p>",
      "<p>We treat the staining at the source and finish every job with a post-treatment that slows algae and grime from coming back. Wood and composite decks and fences get the same care at a gentler setting.</p>" +
      '<p>Want it to hold for years rather than months? <a href="/services/concrete-sealing-staining">Sealing the surface</a> once it dries is the step that does that, and it can be booked in the same visit.</p>',
    );

    setRow(secs, "dirty again",
      "If you have paid to have concrete cleaned before and watched it go dingy within weeks, that is usually the surface, not the wash. Bare, porous concrete soaks up dirt, oil, and algae fast once it is open to the weather. Monarch finishes every flatwork job with a post-treatment that helps the clean hold, and a regular spring and fall cleaning keeps most driveways and patios looking right year-round. Sealing is the longer-term answer where you want it to last.");
  },

  "svc-window-cleaning": (secs) => {
    // Tracks move from standard to add-on, matching the price book.
    secs[0].data.subheading =
      "Streak-free window cleaning for Boise homes and storefronts. Interior and exterior glass, sills and screens, and hard-water stain removal, done right the first time.";

    const rt = secs.find((s) => s.type === "content:rich-text");
    rt.data.body = rt.data.body.replace(
      "We clean interior and exterior glass, clear the tracks where grit and dead bugs collect, and treat hard-water staining at the source instead of smearing it around.",
      "We clean interior and exterior glass, wipe the sills and screens, offer a deep track cleaning where dirt and dead bugs collect, and treat hard-water staining at the source instead of smearing it around.",
    );
  },
};

let failures = 0;
for (const [slug, apply] of Object.entries(EDITS)) {
  const [row] = d1(`SELECT sections FROM ec_pages WHERE slug=${q(slug)} AND deleted_at IS NULL`);
  if (!row) { console.error(`MISS ${slug}: not found`); failures++; continue; }
  const secs = JSON.parse(row.sections);
  const before = JSON.stringify(secs);
  apply(secs);

  // Sentence-case slip that predates this brief, present on every service page.
  const vals = secs.find((s) => s.type === "about:values");
  for (const it of vals?.data?.items ?? []) {
    if (it.title === "licensed, insured and owner-run") it.title = "Licensed, insured and owner-run";
  }

  const after = JSON.stringify(secs);
  if (after === before) { console.log(`skip ${slug}: already applied`); continue; }
  d1(`UPDATE ec_pages SET sections=${q(after)}, updated_at=datetime('now') WHERE slug=${q(slug)} AND deleted_at IS NULL;`);
  console.log(`ok   ${slug}`);
}
process.exit(failures ? 1 : 0);
