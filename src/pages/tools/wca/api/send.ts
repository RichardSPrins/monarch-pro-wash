/**
 * Send the report to the customer, then push the assessment to Zolato.
 *
 *   GET  ?id=...   the exact email that would go out, for the preview
 *   POST {id}      send it
 *
 * ORDER MATTERS. The email goes first and its result is final. The Zolato sync
 * runs afterwards and its failure is reported but never turned into a failed
 * send: the customer's report is the deliverable, Zolato is bookkeeping, and
 * an owner standing in a driveway should not be told the report failed because
 * a CRM was briefly unavailable.
 *
 * SEND IS REFUSED without an email address and without the consent box, both
 * checked here rather than only in the page. The consent box is what makes the
 * message something the customer agreed to receive.
 */
import type { APIRoute } from "astro";
import { EMAIL_SUBJECT } from "@/lib/wca/config";
import * as db from "@/lib/wca/db";
import { sendReportEmail } from "@/lib/wca/email";
import { siteOrigin } from "@/lib/wca/env";
import { isResponse, json, readJson, requireSession } from "@/lib/wca/guard";
import { ASSESSMENT_ID_RE } from "@/lib/wca/ids";
import { getRecord, putRecord } from "@/lib/wca/storage";
import { syncAssessment } from "@/lib/wca/sync";
import { buildEmail } from "@/lib/wca/view";

export const prerender = false;

export const GET: APIRoute = async ({ request, url }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.DB || !env.MEDIA) return json({ ok: false, error: "storage_unavailable" }, 503);

  const id = url.searchParams.get("id") ?? "";
  if (!ASSESSMENT_ID_RE.test(id)) return json({ ok: false, error: "bad_id" }, 400);
  const row = await db.findById(env.DB, id);
  const record = row ? await getRecord(env.MEDIA, id) : null;
  if (!row || !record) return json({ ok: false, error: "not_found" }, 404);

  const reportUrl = `${siteOrigin(env, request)}/r/${row.report_token}`;
  return json({
    ok: true,
    to: record.customer.email,
    bcc: env.WCA_REPLY_TO ?? null,
    email: buildEmail(record, reportUrl, EMAIL_SUBJECT),
  });
};

export const POST: APIRoute = async ({ request }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.DB || !env.MEDIA) return json({ ok: false, error: "storage_unavailable" }, 503);

  const body = await readJson<{ id?: string }>(request);
  const id = String(body?.id ?? "");
  if (!ASSESSMENT_ID_RE.test(id)) return json({ ok: false, error: "bad_id" }, 400);

  const row = await db.findById(env.DB, id);
  const record = row ? await getRecord(env.MEDIA, id) : null;
  if (!row || !record) return json({ ok: false, error: "not_found" }, 404);

  if (!record.customer.email) return json({ ok: false, error: "no_email" }, 422);
  if (!record.consent.checked) return json({ ok: false, error: "no_consent" }, 422);
  if (!env.RESEND_API_KEY) return json({ ok: false, error: "email_not_configured" }, 503);

  const origin = siteOrigin(env, request);
  const reportUrl = `${origin}/r/${row.report_token}`;
  const sent = await sendReportEmail(
    env.RESEND_API_KEY,
    record.customer.email,
    env.WCA_REPLY_TO ?? "",
    buildEmail(record, reportUrl, EMAIL_SUBJECT),
  );

  if (!sent.ok) return json({ ok: false, error: "send_failed", detail: sent.error }, 502);

  const now = new Date().toISOString();
  record.status = "sent";
  record.sentAt = now;
  record.updatedAt = now;
  await putRecord(env.MEDIA, record);
  await db.markSent(env.DB, id, now);

  // Zolato runs after the send and cannot undo it.
  let sync = null;
  if (env.ZOLATO_API_KEY) {
    const fresh = (await db.findById(env.DB, id))!;
    sync = await syncAssessment(env.DB, env.ZOLATO_API_KEY, record, fresh, reportUrl, reportUrl);
  }

  return json({ ok: true, sentAt: now, emailId: sent.id ?? null, reportUrl, sync });
};
