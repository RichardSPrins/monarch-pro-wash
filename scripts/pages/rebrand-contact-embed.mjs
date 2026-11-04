#!/usr/bin/env node
/**
 * Point the contact-page Zolato embed at the Monarch Pro Wash BRAND form.
 *
 * WHY THIS MATTERS MORE THAN A LABEL
 * Zolato shipped Brands in Nov 2026. The form that was on this page predates
 * that feature, so its config now reports `brand: null`, and Zolato falls back
 * to the legal entity name for an unbranded form. The practical effect was the
 * quote form on a Monarch Pro Wash website introducing itself as "Monarch
 * Property Services, LLC" - including in the SMS and email consent checkboxes
 * the visitor actually ticks:
 *
 *   old: "...receive text messages from Monarch Property Services, LLC..."
 *   new: "...receive text messages from Monarch Pro Wash..."
 *
 * That is the real reason for this change. A consent record should name the
 * sender the person will actually hear from, and texts from this business go
 * out as Pro Wash. The brand tag on the lead is a bonus, not the point.
 *
 * The two forms are otherwise IDENTICAL - verified by diffing both configs
 * from GET /api/intake/form/<token>: same six fields and labels, same
 * headline, subhead, button label and success message, same 100 price-book
 * services, same honeypot key, same consent versions (sms-v2, email-v1). So
 * this swap changes branding and nothing else, which is why it is safe to run
 * against the live row.
 *
 * NOT AN ENV VAR. Audited: the form id has never been configuration. It lives
 * in this CMS row and in the CONTACT_EMBED constant in scripts/copy-prose.mjs,
 * both updated together. ZOLATO_API_KEY is unrelated and unchanged - it is
 * business-scoped, and the public Leads API has no brand parameter at all
 * (probed: `brand`, `brand_id` and `form_id` are each refused with a 422
 * "unknown field"). Confirmed independently by Zolato: API keys carry no brand
 * binding. Brands attach through Lead Intake forms only.
 *
 * Idempotent: re-running once the new id is in place is a no-op.
 */
import { execFileSync } from "node:child_process";

const DB = "monarch-pro-wash-db";
const OLD_ID = "DiYl3djJjSt8QgQmCQjjp_f8";
const NEW_ID = "R0fpqk_qsFrbJb6UH0VEPNyh";

const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const d1 = (sql) => {
  const out = execFileSync(
    "npx",
    ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] },
  );
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
};

const rows = d1(
  `SELECT slug, sections FROM ec_pages WHERE slug='contact' AND deleted_at IS NULL;`,
);
if (!rows.length) {
  console.error("No live contact page. Nothing to do.");
  process.exit(1);
}

const sections = JSON.parse(rows[0].sections);
const sec = sections.find((s) => s.type === "contact:hours-map-form");
if (!sec?.data?.embed) {
  console.error("contact:hours-map-form has no embed block. Nothing to do.");
  process.exit(1);
}

const embed = sec.data.embed;
if (embed.formId === NEW_ID) {
  console.log("Already on the Pro Wash brand form. No change.");
  process.exit(0);
}
if (embed.formId !== OLD_ID) {
  console.error(`Unexpected form id ${embed.formId}. Refusing to overwrite.`);
  process.exit(1);
}

embed.formId = NEW_ID;
embed.hostedUrl = `https://zolato.ai/f/${NEW_ID}`;

d1(
  `UPDATE ec_pages SET sections=${q(JSON.stringify(sections))}, ` +
    `updated_at=datetime('now') WHERE slug='contact' AND deleted_at IS NULL;`,
);

const after = JSON.parse(
  d1(`SELECT sections FROM ec_pages WHERE slug='contact' AND deleted_at IS NULL;`)[0].sections,
).find((s) => s.type === "contact:hours-map-form").data.embed;

console.log(`  formId    ${OLD_ID} -> ${after.formId}`);
console.log(`  hostedUrl -> ${after.hostedUrl}`);
console.log(after.formId === NEW_ID ? "OK" : "VERIFY FAILED");
process.exit(after.formId === NEW_ID ? 0 : 1);
