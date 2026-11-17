/**
 * Save an assessment: the full record to R2, the queryable parts to D1.
 *
 * The id and the report token are both minted HERE, never accepted from the
 * browser. The token is what opens a customer's report, so a client that could
 * choose it could choose someone else's.
 *
 * CONSENT IS STAMPED SERVER SIDE. The client sends only whether the box was
 * ticked; the wording and the version come from the one constant the form
 * renders, so the record cannot claim the customer agreed to something other
 * than what was on screen.
 *
 * LOCKING. A sent assessment refuses edits unless the caller passes
 * `unlock: true`, which is the "Edit after sending" action. That writes a dated
 * line into the change log, which is what puts "Updated" on the report. The
 * token does not change, so a link already in the customer's inbox keeps
 * working.
 */
import type { APIRoute } from "astro";
import { CONSENT_TEXT, CONSENT_VERSION } from "@/content/copy/consent";
import * as db from "@/lib/wca/db";
import { siteOrigin } from "@/lib/wca/env";
import { isResponse, json, readJson, requireSession } from "@/lib/wca/guard";
import { assessmentIdFrom, baseAssessmentId, newReportToken } from "@/lib/wca/ids";
import { putRecord, getRecord } from "@/lib/wca/storage";
import { recommendPlan } from "@/lib/wca/recommend";
import {
  EMPTY_CHOICES,
  EMPTY_COUNTS,
  emptyScores,
  type Assessment,
  type Stories,
} from "@/lib/wca/types";

export const prerender = false;

interface SaveBody {
  assessment: Partial<Assessment>;
  unlock?: boolean;
}

const str = (v: unknown, max = 500): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

const int = (v: unknown, max = 999): number => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};

export const POST: APIRoute = async ({ request }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.DB || !env.MEDIA) return json({ ok: false, error: "storage_unavailable" }, 503);

  const body = await readJson<SaveBody>(request);
  const incoming = body?.assessment;
  if (!incoming) return json({ ok: false, error: "invalid_body" }, 400);

  const name = str(incoming.customer?.name, 200);
  const email = str(incoming.customer?.email, 254);
  const phone = str(incoming.customer?.phone, 40);
  if (!name) return json({ ok: false, error: "name_required" }, 422);
  if (!email && !phone) return json({ ok: false, error: "contact_required" }, 422);

  const now = new Date().toISOString();
  const assessedOn = /^\d{4}-\d{2}-\d{2}$/.test(String(incoming.assessedOn))
    ? String(incoming.assessedOn)
    : now.slice(0, 10);

  // An id that is already set belongs to a record we have; a missing one is a
  // new assessment and takes the next free id for this surname and date.
  let id = str(incoming.id, 64);
  let existing: db.AssessmentRow | null = id ? await db.findById(env.DB, id) : null;
  if (!id || !existing) {
    const base = baseAssessmentId(assessedOn, name);
    id = assessmentIdFrom(base, await db.idsWithPrefix(env.DB, base));
    existing = null;
  }

  if (existing?.status === "sent" && !body?.unlock) {
    return json({ ok: false, error: "locked", id }, 409);
  }

  const prior = existing ? await getRecord(env.MEDIA, id) : null;
  const changeLog = [...(prior?.changeLog ?? [])];
  let status: Assessment["status"] = (prior?.status ?? "draft") as Assessment["status"];
  if (existing?.status === "sent" && body?.unlock) {
    changeLog.push({ at: now, note: `Edited after sending on ${now.slice(0, 10)}.` });
  }
  // A link that was turned off stays off through an edit. Turning it back on is
  // its own deliberate action, not a side effect of saving.
  if (status !== "link_off") status = existing?.status === "sent" ? "sent" : "draft";

  const counts = { ...EMPTY_COUNTS };
  for (const k of Object.keys(counts) as (keyof typeof counts)[]) {
    counts[k] = int((incoming.counts as Record<string, unknown> | undefined)?.[k]);
  }

  const scores = emptyScores();
  for (const k of Object.keys(scores) as (keyof typeof scores)[]) {
    const incomingScore = (incoming.scores as Record<string, { rating?: unknown; note?: unknown }> | undefined)?.[k];
    const rating = incomingScore?.rating;
    scores[k] = {
      rating: rating === "good" || rating === "watch" || rating === "needs_care" ? rating : null,
      note: str(incomingScore?.note, 1000),
    };
  }

  const storiesRaw = Number(incoming.customer?.stories);
  const stories = (storiesRaw === 2 || storiesRaw === 3 ? storiesRaw : 1) as Stories;

  const consentChecked = Boolean(incoming.consent?.checked);
  const record: Assessment = {
    version: 1,
    id,
    status,
    customer: { name, email, phone, address: str(incoming.customer?.address), stories },
    assessedOn,
    consent: {
      checked: consentChecked,
      // Keep the first time it was ticked rather than restamping on every save.
      at: consentChecked ? (prior?.consent?.at ?? now) : null,
      version: CONSENT_VERSION,
      text: CONSENT_TEXT,
    },
    counts,
    scores,
    photos: Array.isArray(incoming.photos)
      ? incoming.photos.slice(0, 60).map((p) => ({
          id: str(p?.id, 40),
          area: p?.area,
          caption: str(p?.caption, 200),
        }))
      : [],
    choices: { ...EMPTY_CHOICES, ...(incoming.choices ?? {}) },
    selected: Array.isArray(incoming.selected) ? incoming.selected.map((s) => str(s, 40)) : [],
    whyOverrides: (incoming.whyOverrides as Record<string, string>) ?? {},
    plan: incoming.plan ?? recommendPlan(scores),
    previousAssessmentId: str(incoming.previousAssessmentId, 64) || null,
    previousScores: incoming.previousScores ?? null,
    changeLog,
    sentAt: prior?.sentAt ?? null,
    createdAt: prior?.createdAt ?? now,
    updatedAt: now,
  };

  const token = existing?.report_token ?? newReportToken();

  await putRecord(env.MEDIA, record);
  await db.upsert(
    env.DB,
    {
      id,
      report_token: token,
      status,
      customer_name: name,
      email: email || null,
      phone: phone || null,
      address: record.customer.address || null,
      stories,
      assessed_on: assessedOn,
      consent_at: record.consent.at,
      previous_assessment_id: record.previousAssessmentId,
    },
    now,
  );

  const origin = siteOrigin(env, request);
  return json({
    ok: true,
    id,
    token,
    status,
    reportUrl: `${origin}/r/${token}`,
    savedAt: now,
  });
};
