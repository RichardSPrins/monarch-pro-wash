/**
 * Push the assessment to Zolato on its own, without sending email.
 *
 * Two cases need this: a customer with a phone number and no email, where the
 * link goes out by text and nothing triggers a send; and a retry after a sync
 * that failed. Both are a button in the tool.
 *
 * `customerId` resolves the 409 case: when Zolato finds more than one matching
 * customer it guesses nothing, hands back the candidates, and the owner picks.
 * That pick is saved, so it is asked once per customer and never again.
 */
import type { APIRoute } from "astro";
import * as db from "@/lib/wca/db";
import { siteOrigin } from "@/lib/wca/env";
import { isResponse, json, readJson, requireSession } from "@/lib/wca/guard";
import { ASSESSMENT_ID_RE } from "@/lib/wca/ids";
import { getRecord } from "@/lib/wca/storage";
import { syncAssessment } from "@/lib/wca/sync";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.DB || !env.MEDIA) return json({ ok: false, error: "storage_unavailable" }, 503);
  if (!env.ZOLATO_API_KEY) return json({ ok: false, error: "zolato_not_configured" }, 503);

  const body = await readJson<{ id?: string; customerId?: string }>(request);
  const id = String(body?.id ?? "");
  if (!ASSESSMENT_ID_RE.test(id)) return json({ ok: false, error: "bad_id" }, 400);

  const now = new Date().toISOString();
  if (body?.customerId) {
    await db.patchSync(env.DB, id, { zolato_customer_id: String(body.customerId) }, now);
  }

  const row = await db.findById(env.DB, id);
  const record = row ? await getRecord(env.MEDIA, id) : null;
  if (!row || !record) return json({ ok: false, error: "not_found" }, 404);

  const reportUrl = `${siteOrigin(env, request)}/r/${row.report_token}`;
  const result = await syncAssessment(env.DB, env.ZOLATO_API_KEY, record, row, reportUrl, reportUrl);
  return json({ ok: result.ok, sync: result });
};
