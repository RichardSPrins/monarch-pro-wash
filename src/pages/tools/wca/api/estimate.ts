/**
 * Link a Zolato estimate to an assessment, then send the photos to it.
 *
 *   GET  ?id=...                      the customer's open estimates, newest first
 *   POST {id, estimateNumber}         link it, resend the card, attach photos
 *
 * This runs AFTER the owner has built the estimate in Zolato, which is why it
 * is a separate action rather than part of the send. Resending the assessment
 * with `estimate_number` makes the same card appear on the estimate as well as
 * the customer, and the photos then ride along into the job when the estimate
 * converts.
 *
 * Photos already attached are recorded on the row and skipped, so pressing the
 * button twice does not give Zolato two copies of every photo.
 */
import type { APIRoute } from "astro";
import * as db from "@/lib/wca/db";
import { siteOrigin } from "@/lib/wca/env";
import { isResponse, json, readJson, requireSession } from "@/lib/wca/guard";
import { ASSESSMENT_ID_RE } from "@/lib/wca/ids";
import { getRecord } from "@/lib/wca/storage";
import {
  attachEstimatePhotos,
  chunkPhotos,
  lookupCustomer,
  upsertAssessment,
  ZolatoError,
} from "@/lib/wca/zolato";
import { buildZolatoData, zolatoTitle } from "@/lib/wca/view";

export const prerender = false;

export const GET: APIRoute = async ({ request, url }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.DB) return json({ ok: false, error: "storage_unavailable" }, 503);
  if (!env.ZOLATO_API_KEY) return json({ ok: false, error: "zolato_not_configured" }, 503);

  const id = url.searchParams.get("id") ?? "";
  if (!ASSESSMENT_ID_RE.test(id)) return json({ ok: false, error: "bad_id" }, 400);
  const row = await db.findById(env.DB, id);
  if (!row) return json({ ok: false, error: "not_found" }, 404);
  if (!row.zolato_customer_id) return json({ ok: false, error: "not_synced" }, 409);

  try {
    const found = await lookupCustomer(env.ZOLATO_API_KEY, { customer_id: row.zolato_customer_id });
    return json({ ok: true, estimates: found.estimates ?? [] });
  } catch (err) {
    const message = err instanceof ZolatoError ? err.plain : "Could not reach Zolato.";
    return json({ ok: false, error: message }, 502);
  }
};

export const POST: APIRoute = async ({ request }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.DB || !env.MEDIA) return json({ ok: false, error: "storage_unavailable" }, 503);
  if (!env.ZOLATO_API_KEY) return json({ ok: false, error: "zolato_not_configured" }, 503);

  const body = await readJson<{ id?: string; estimateNumber?: string }>(request);
  const id = String(body?.id ?? "");
  const estimateNumber = String(body?.estimateNumber ?? "").trim();
  if (!ASSESSMENT_ID_RE.test(id)) return json({ ok: false, error: "bad_id" }, 400);
  if (!estimateNumber) return json({ ok: false, error: "estimate_required" }, 422);

  const row = await db.findById(env.DB, id);
  const record = row ? await getRecord(env.MEDIA, id) : null;
  if (!row || !record) return json({ ok: false, error: "not_found" }, 404);
  if (!row.zolato_customer_id) return json({ ok: false, error: "not_synced" }, 409);

  const now = new Date().toISOString();
  const origin = siteOrigin(env, request);
  const reportUrl = `${origin}/r/${row.report_token}`;

  // 1. Put the card on the estimate as well as the customer.
  try {
    await upsertAssessment(env.ZOLATO_API_KEY, {
      customer_id: row.zolato_customer_id,
      estimate_number: estimateNumber,
      external_id: record.id,
      title: zolatoTitle(record),
      assessed_at: new Date(`${record.assessedOn}T12:00:00Z`).toISOString(),
      pdf_url: reportUrl,
      data: buildZolatoData(record, reportUrl),
    });
  } catch (err) {
    const message = err instanceof ZolatoError ? err.plain : "Could not reach Zolato.";
    await db.patchSync(env.DB, id, { zolato_sync_status: "failed", zolato_last_error: message }, now);
    return json({ ok: false, error: message }, 502);
  }

  await db.patchSync(
    env.DB,
    id,
    {
      zolato_estimate_number: estimateNumber,
      zolato_sync_status: "synced",
      zolato_synced_at: now,
      zolato_last_error: null,
    },
    now,
  );

  // 2. Send the photos Zolato has not already taken a copy of.
  const alreadySent = new Set(JSON.parse(row.zolato_photos_sent || "[]") as string[]);
  const pending = record.photos.filter((p) => !alreadySent.has(p.id));
  let attached = 0;
  const failed: { url: string; reason: string }[] = [];

  for (const batch of chunkPhotos(pending)) {
    const urls = batch.map((p) => `${origin}/r/${row.report_token}/photos/${p.id}.jpg`);
    try {
      const res = await attachEstimatePhotos(env.ZOLATO_API_KEY, { estimate_number: estimateNumber }, urls);
      attached += res.photos.attached;
      failed.push(...res.photos.failed);
      const failedUrls = new Set(res.photos.failed.map((f) => f.url));
      for (const [i, p] of batch.entries()) {
        if (!failedUrls.has(urls[i])) alreadySent.add(p.id);
      }
    } catch (err) {
      const message = err instanceof ZolatoError ? err.plain : "Could not reach Zolato.";
      await db.patchSync(env.DB, id, { zolato_photos_sent: JSON.stringify([...alreadySent]) }, now);
      return json({ ok: false, estimateNumber, attached, failed, error: message }, 502);
    }
  }

  await db.patchSync(env.DB, id, { zolato_photos_sent: JSON.stringify([...alreadySent]) }, now);
  return json({ ok: true, estimateNumber, attached, failed, skipped: record.photos.length - pending.length });
};
