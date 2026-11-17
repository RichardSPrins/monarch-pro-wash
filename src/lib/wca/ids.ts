/**
 * Assessment ids and report tokens. These are two different things on purpose.
 *
 * The ASSESSMENT ID is readable, guessable and goes everywhere: the screen, the
 * report, the email, and Zolato's `external_id` and notes. Resending the same
 * one updates the same Zolato card, which is what makes a correction safe.
 *
 * The REPORT TOKEN is the only thing that opens a customer's report. It is
 * separate precisely because the id is not a secret: anyone who can read a
 * Zolato note can work out that WCA-20261112-PRINS exists, and that must not be
 * enough to open the photos of that house. 192 bits of randomness, so it is not
 * enumerable either.
 */

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** 24 random bytes, URL-safe. Well past the 128 bits the brief asks for. */
export function newReportToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(24)));
}

/** A token we could have issued. Checked before touching the database. */
export const TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/;

/** Short random id for a photo. Unguessable, and the filename in R2. */
export function newPhotoId(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(12)));
}

export const PHOTO_ID_RE = /^[A-Za-z0-9_-]{10,32}$/;

/**
 * Surname slug for the id: the first five letters of the last word of the name,
 * uppercase, letters only. "Jane Prinsley" gives PRINS, "Jo Li" gives LI, and a
 * name with no letters at all gives CUST rather than an empty segment.
 */
export function surnameSlug(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  for (let i = words.length - 1; i >= 0; i--) {
    const letters = words[i].replace(/[^A-Za-z]/g, "").toUpperCase();
    if (letters) return letters.slice(0, 5);
  }
  return "CUST";
}

/** "2026-11-12" or a Date, to "20261112". */
export function compactDate(d: string | Date): string {
  const s = typeof d === "string" ? d : d.toISOString().slice(0, 10);
  return s.slice(0, 10).replace(/-/g, "");
}

/** The id before collision handling: WCA-20261112-PRINS. */
export function baseAssessmentId(assessedOn: string | Date, name: string): string {
  return `WCA-${compactDate(assessedOn)}-${surnameSlug(name)}`;
}

/**
 * Add the suffix for the nth assessment sharing a base. The first is bare, so
 * the common case stays clean and only a genuine same-day collision grows a
 * "-2". `taken` is whatever the caller found in D1.
 */
export function assessmentIdFrom(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  // 99 assessments for one surname on one day is not a real case, but falling
  // back to a random suffix beats throwing in front of a customer.
  return `${base}-${base64url(crypto.getRandomValues(new Uint8Array(4)))}`;
}

export const ASSESSMENT_ID_RE = /^WCA-\d{8}-[A-Z]{1,5}(-[A-Za-z0-9_-]{1,8})?$/;
