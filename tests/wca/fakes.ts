/**
 * Minimal stand-ins for the Worker bindings.
 *
 * Just enough D1 and R2 to drive the route handlers: the point of these tests
 * is the access decisions the routes make, not the storage layer, so the fakes
 * answer the two or three queries each route actually issues and nothing else.
 */
import type { AssessmentRow } from "@/lib/wca/db";
import type { Assessment } from "@/lib/wca/types";
import { EMPTY_CHOICES, EMPTY_COUNTS, emptyScores } from "@/lib/wca/types";

export function fakeRow(over: Partial<AssessmentRow> = {}): AssessmentRow {
  return {
    id: "WCA-20261112-PRINS",
    report_token: "tok_aaaaaaaaaaaaaaaaaaaaaaaa",
    status: "sent",
    customer_name: "Jane Prinsley",
    email: "jane@example.com",
    phone: "208-555-0100",
    address: "1 Example St, Boise",
    stories: 1,
    assessed_on: "2026-11-12",
    sent_at: "2026-11-12T20:00:00.000Z",
    previous_assessment_id: null,
    consent_at: "2026-11-12T19:00:00.000Z",
    zolato_customer_id: null,
    zolato_estimate_number: null,
    zolato_sync_status: "not_sent",
    zolato_synced_at: null,
    zolato_last_error: null,
    zolato_photos_sent: "[]",
    created_at: "2026-11-12T18:00:00.000Z",
    updated_at: "2026-11-12T20:00:00.000Z",
    ...over,
  };
}

export function fakeAssessment(over: Partial<Assessment> = {}): Assessment {
  return {
    version: 1,
    id: "WCA-20261112-PRINS",
    status: "draft",
    customer: {
      name: "Jane Prinsley",
      email: "jane@example.com",
      phone: "208-555-0100",
      address: "1 Example St, Boise",
      stories: 1,
    },
    assessedOn: "2026-11-12",
    consent: { checked: true, at: "2026-11-12T19:00:00.000Z", version: "2026-10-19", text: "CONSENT" },
    counts: { ...EMPTY_COUNTS, standardIO: 20, upper: 6 },
    scores: emptyScores(),
    photos: [],
    choices: { ...EMPTY_CHOICES },
    selected: ["win-io"],
    whyOverrides: {},
    plan: "window_2",
    previousAssessmentId: null,
    previousScores: null,
    changeLog: [],
    sentAt: null,
    createdAt: "2026-11-12T18:00:00.000Z",
    updatedAt: "2026-11-12T18:00:00.000Z",
    ...over,
  };
}

/** A D1 that answers `first()` from a lookup table keyed on the bound value. */
export function fakeDb(rows: Record<string, AssessmentRow | null>) {
  return {
    prepare() {
      let bound: unknown[] = [];
      const stmt = {
        bind(...args: unknown[]) {
          bound = args;
          return stmt;
        },
        async first() {
          return rows[String(bound[0])] ?? null;
        },
        async all() {
          return { results: [] };
        },
        async run() {
          return { success: true };
        },
      };
      return stmt;
    },
  } as unknown as import("@cloudflare/workers-types").D1Database;
}

export function fakeBucket(objects: Record<string, unknown> = {}) {
  return {
    async get(key: string) {
      if (!(key in objects)) return null;
      const value = objects[key];
      return {
        body: "stream",
        httpMetadata: { contentType: "image/jpeg" },
        async text() {
          return typeof value === "string" ? value : JSON.stringify(value);
        },
      };
    },
    async put() {},
    async delete() {},
    async list() {
      return { objects: [], truncated: false };
    },
  } as unknown as import("@cloudflare/workers-types").R2Bucket;
}
