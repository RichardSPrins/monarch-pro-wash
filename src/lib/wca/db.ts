/**
 * D1 index for assessments.
 *
 * The full record lives in R2 as one JSON object. D1 holds only what has to be
 * queryable: the token lookup that opens a report, the search that finds a past
 * visit to re-score, and the Zolato sync state. Keeping the scores and photo
 * captions out of D1 means a shape change to the record is a code change, not a
 * migration.
 *
 * TABLE NAME. The brief says `assessments`. It is `wca_assessments` here
 * because this database is shared with EmDash and the site's content: every
 * other application table is prefixed (`ec_*`, `_emdash_*`), and an unprefixed
 * name in a CMS schema that is still on 0.x is asking for a collision.
 */
import type { D1Database } from "@cloudflare/workers-types";

export type SyncStatus = "not_sent" | "synced" | "failed";

export interface AssessmentRow {
  id: string;
  report_token: string;
  status: "draft" | "sent" | "link_off";
  customer_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  stories: number | null;
  assessed_on: string | null;
  sent_at: string | null;
  previous_assessment_id: string | null;
  consent_at: string | null;
  zolato_customer_id: string | null;
  zolato_estimate_number: string | null;
  zolato_sync_status: SyncStatus;
  zolato_synced_at: string | null;
  zolato_last_error: string | null;
  zolato_photos_sent: string;
  created_at: string;
  updated_at: string;
}

export const TABLE = "wca_assessments";

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS ${TABLE} (
  id TEXT PRIMARY KEY,
  report_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'draft',
  customer_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  phone TEXT,
  address TEXT,
  stories INTEGER,
  assessed_on TEXT,
  sent_at TEXT,
  previous_assessment_id TEXT,
  consent_at TEXT,
  zolato_customer_id TEXT,
  zolato_estimate_number TEXT,
  zolato_sync_status TEXT NOT NULL DEFAULT 'not_sent',
  zolato_synced_at TEXT,
  zolato_last_error TEXT,
  zolato_photos_sent TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ${TABLE}_email_idx ON ${TABLE} (email);
CREATE INDEX IF NOT EXISTS ${TABLE}_phone_idx ON ${TABLE} (phone);
CREATE INDEX IF NOT EXISTS ${TABLE}_name_idx ON ${TABLE} (customer_name);
CREATE INDEX IF NOT EXISTS ${TABLE}_created_idx ON ${TABLE} (created_at);
`.trim();

export async function findByToken(db: D1Database, token: string): Promise<AssessmentRow | null> {
  return await db
    .prepare(`SELECT * FROM ${TABLE} WHERE report_token = ?1`)
    .bind(token)
    .first<AssessmentRow>();
}

export async function findById(db: D1Database, id: string): Promise<AssessmentRow | null> {
  return await db.prepare(`SELECT * FROM ${TABLE} WHERE id = ?1`).bind(id).first<AssessmentRow>();
}

/** Ids already used today for this surname, so a collision can take a suffix. */
export async function idsWithPrefix(db: D1Database, base: string): Promise<Set<string>> {
  const { results } = await db
    .prepare(`SELECT id FROM ${TABLE} WHERE id = ?1 OR id LIKE ?2`)
    .bind(base, `${base}-%`)
    .all<{ id: string }>();
  return new Set((results ?? []).map((r) => r.id));
}

/**
 * Past-assessment search by id, name, email or phone. Phone is compared on
 * digits only, because the same number gets typed five different ways.
 */
export async function search(db: D1Database, q: string, limit = 20): Promise<AssessmentRow[]> {
  const like = `%${q.trim()}%`;
  const digits = q.replace(/\D/g, "");
  const phoneLike = digits.length >= 7 ? `%${digits.slice(-7)}%` : "\u0000";
  const { results } = await db
    .prepare(
      `SELECT * FROM ${TABLE}
        WHERE id LIKE ?1 COLLATE NOCASE
           OR customer_name LIKE ?1 COLLATE NOCASE
           OR email LIKE ?1 COLLATE NOCASE
           OR replace(replace(replace(replace(coalesce(phone,''),' ',''),'-',''),'(',''),')','') LIKE ?2
        ORDER BY created_at DESC
        LIMIT ?3`,
    )
    .bind(like, phoneLike, limit)
    .all<AssessmentRow>();
  return results ?? [];
}

export interface UpsertInput {
  id: string;
  report_token: string;
  status: AssessmentRow["status"];
  customer_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  stories: number | null;
  assessed_on: string | null;
  consent_at: string | null;
  previous_assessment_id: string | null;
}

/**
 * Insert or update the index row. The token is written once, on insert, and
 * never overwritten: a saved report link has to keep working across edits, and
 * `excluded.report_token` would silently reissue it on every autosave.
 */
export async function upsert(db: D1Database, v: UpsertInput, now: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO ${TABLE}
         (id, report_token, status, customer_name, email, phone, address, stories,
          assessed_on, sent_at, previous_assessment_id, consent_at,
          zolato_customer_id, zolato_estimate_number, zolato_sync_status,
          zolato_synced_at, zolato_last_error, zolato_photos_sent, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL, ?10, ?11,
               NULL, NULL, 'not_sent', NULL, NULL, '[]', ?12, ?12)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         customer_name = excluded.customer_name,
         email = excluded.email,
         phone = excluded.phone,
         address = excluded.address,
         stories = excluded.stories,
         assessed_on = excluded.assessed_on,
         previous_assessment_id = excluded.previous_assessment_id,
         consent_at = excluded.consent_at,
         updated_at = excluded.updated_at`,
    )
    .bind(
      v.id,
      v.report_token,
      v.status,
      v.customer_name,
      v.email,
      v.phone,
      v.address,
      v.stories,
      v.assessed_on,
      v.previous_assessment_id,
      v.consent_at,
      now,
    )
    .run();
}

export async function markSent(db: D1Database, id: string, at: string): Promise<void> {
  await db
    .prepare(`UPDATE ${TABLE} SET status='sent', sent_at=?2, updated_at=?2 WHERE id=?1`)
    .bind(id, at)
    .run();
}

export async function setStatus(
  db: D1Database,
  id: string,
  status: AssessmentRow["status"],
  at: string,
): Promise<void> {
  await db
    .prepare(`UPDATE ${TABLE} SET status=?2, updated_at=?3 WHERE id=?1`)
    .bind(id, status, at)
    .run();
}

export interface SyncPatch {
  zolato_customer_id?: string | null;
  zolato_estimate_number?: string | null;
  zolato_sync_status?: SyncStatus;
  zolato_synced_at?: string | null;
  zolato_last_error?: string | null;
  zolato_photos_sent?: string;
}

export async function patchSync(
  db: D1Database,
  id: string,
  patch: SyncPatch,
  now: string,
): Promise<void> {
  const cols = Object.keys(patch) as (keyof SyncPatch)[];
  if (cols.length === 0) return;
  const sets = cols.map((c, i) => `${c} = ?${i + 2}`).join(", ");
  await db
    .prepare(`UPDATE ${TABLE} SET ${sets}, updated_at = ?${cols.length + 2} WHERE id = ?1`)
    .bind(id, ...cols.map((c) => patch[c] ?? null), now)
    .run();
}

/** Rows past the retention window, for the prune script. */
export async function expiredIds(db: D1Database, before: string): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT id FROM ${TABLE} WHERE created_at < ?1`)
    .bind(before)
    .all<{ id: string }>();
  return (results ?? []).map((r) => r.id);
}

export async function deleteRow(db: D1Database, id: string): Promise<void> {
  await db.prepare(`DELETE FROM ${TABLE} WHERE id = ?1`).bind(id).run();
}
