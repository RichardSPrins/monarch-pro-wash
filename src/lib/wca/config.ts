/**
 * Window Care Assessment: every value that is a business decision rather than
 * code. SKUs, service names, the phone number, retention, feature flags.
 *
 * THERE ARE NO PRICES IN THIS FILE AND THERE MUST NEVER BE.
 * Pricing lives in Zolato and reaches the customer as a separate written
 * estimate. This tool emits service names, SKUs and quantities only. A test
 * asserts that nothing this module produces contains a "$".
 */

/** Owner contact shown in the report footer and the email body. */
export const PHONE_DISPLAY = "458-209-7735";
export const PHONE_TEL = "+14582097735";
export const WEBSITE_DISPLAY = "monarchprowashidaho.com";
export const OWNER_NAME = "Richard Prins";
export const BUSINESS_NAME = "Monarch Pro Wash";

/** The Zolato brand these assessments belong to. See docs/lead-capture.md. */
export const ZOLATO_BRAND = "Monarch Pro Wash";

/**
 * Lead source sent to Zolato. It must exist in the business's source list or
 * Zolato silently falls back to the key's default source ("Website" as of
 * 2026-11-16). Add it under Settings before relying on it for reporting.
 */
export const ZOLATO_SOURCE = "Window Care Assessment";

/**
 * How long assessment records and photos are kept, in months.
 *
 * Deliberately NOT the 90 days that /photo-quote uploads get. Those are a
 * one-off lead attachment; these are the baseline a plan customer gets
 * re-scored against months later, so a 90-day sweep would delete the "before"
 * half of every comparison. The R2 lifecycle rule and the D1 prune script both
 * read from here.
 */
export const RETENTION_MONTHS = 24;
export const RETENTION_DAYS = 730;

/** R2 key prefix. Kept off quote-photos/ so the 90-day rule cannot reach it. */
export const R2_PREFIX = "wca/";

/** Owner session lifetime after a correct PIN. */
export const SESSION_HOURS = 12;

/** PIN attempt limiter: 5 failures in 10 minutes locks the IP for 15. */
export const PIN_MAX_ATTEMPTS = 5;
export const PIN_WINDOW_S = 10 * 60;
export const PIN_LOCK_S = 15 * 60;

/** Longest edge for an uploaded photo, in pixels. Resized in the browser. */
export const PHOTO_MAX_EDGE = 1600;
/** Hard cap at the route, for anything that bypasses the page. */
export const PHOTO_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Screen repair is parked for the brand. Flipping this to true adds Rescreen
 * to the recommendation set; nothing else needs to change.
 */
export const offerRescreen = false;

/**
 * Email sender. Reply-to comes from the WCA_REPLY_TO secret, never hardcoded.
 *
 * A dedicated sending subdomain, kept apart from everything else that sends
 * mail for this business:
 *
 *   monarchprowashidaho.com            Zoho mailboxes, person to person.
 *                                      Carries NO sending records at all.
 *   marketing.monarchprowashidaho.com  Zolato campaigns. Zolato is itself built
 *                                      on Resend, so its records look like ours.
 *   reports.monarchprowashidaho.com    This tool, on our own Resend account.
 *
 * Two corrections worth keeping, because each one cost a round trip:
 *
 * 1. Resend does NOT need an include merged into the apex SPF record. It puts
 *    its own SPF on a return-path subdomain. An earlier version of this comment
 *    used that imagined constraint as the reason to avoid the apex. The reason
 *    was wrong even though avoiding the apex turned out to be right.
 * 2. This account is on Resend FORGE, which issues CNAMEs (`rsend.*`, `send.*`)
 *    where the older docs show a TXT SPF plus an MX. Adding both sets puts a
 *    CNAME alongside other records at a single name, which DNS forbids, and the
 *    domain then never verifies. Copy whatever the Resend dashboard shows for
 *    this domain, and nothing else.
 *
 * DMARC is `p=reject; sp=reject; adkim=s; aspf=s`; `sp=reject` covers this
 * subdomain. Strict DKIM alignment holds because Resend signs with
 * d=reports.monarchprowashidaho.com, matching this From domain exactly. Strict
 * SPF does not align, so DKIM carries DMARC alone. Under `p=reject` that means
 * a broken DKIM record gets reports REJECTED, not spam-foldered. If a customer
 * says nothing arrived, check that
 * `resend._domainkey.reports.monarchprowashidaho.com` resolves before anything
 * else.
 *
 * Not `no-reply@`. This is the deliverable of an in-person visit and a reply is
 * the outcome we want; a no-reply address tells the customer not to, and costs
 * engagement signal with mailbox providers for no gain, since Reply-To already
 * routes replies to WCA_REPLY_TO.
 */
export const EMAIL_FROM = "Monarch Pro Wash <hello@reports.monarchprowashidaho.com>";
export const EMAIL_SUBJECT = "Your Window Care Report from Monarch Pro Wash";

/** Report palette. Chips differ in lightness, not only hue, so they survive
 *  greyscale printing and colour-vision differences. */
export const REPORT_COLORS = {
  navy: "#0e2a3f",
  orange: "#e85c2b",
  goodBg: "#e1f2f4",
  goodFg: "#06303a",
  watchBg: "#fde9df",
  watchFg: "#8a3410",
  needsBg: "#0e2a3f",
  needsFg: "#ffffff",
} as const;
