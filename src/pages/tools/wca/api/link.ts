/**
 * Turn the report link off, or back on.
 *
 * Turning it off makes /r/<token> and everything under it return 404 for
 * everyone, which includes the "Open PDF" link stored on the Zolato assessment
 * card. The tool warns about that before calling this, because the card looks
 * fine afterwards and simply stops working.
 *
 * The token itself is kept rather than destroyed, so turning the link back on
 * revives the same URL instead of orphaning the one already in the customer's
 * inbox.
 */
import type { APIRoute } from "astro";
import * as db from "@/lib/wca/db";
import { isResponse, json, readJson, requireSession } from "@/lib/wca/guard";
import { ASSESSMENT_ID_RE } from "@/lib/wca/ids";
import { getRecord, putRecord } from "@/lib/wca/storage";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.DB || !env.MEDIA) return json({ ok: false, error: "storage_unavailable" }, 503);

  const body = await readJson<{ id?: string; on?: boolean }>(request);
  const id = String(body?.id ?? "");
  if (!ASSESSMENT_ID_RE.test(id)) return json({ ok: false, error: "bad_id" }, 400);

  const row = await db.findById(env.DB, id);
  const record = row ? await getRecord(env.MEDIA, id) : null;
  if (!row || !record) return json({ ok: false, error: "not_found" }, 404);

  const now = new Date().toISOString();
  // Back on means back to whatever it was: a report that had been sent is
  // still sent, and one that never went out is still a draft.
  const status = body?.on === true ? (record.sentAt ? "sent" : "draft") : "link_off";

  record.status = status;
  record.updatedAt = now;
  record.changeLog.push({
    at: now,
    note: status === "link_off" ? "Report link turned off." : "Report link turned back on.",
  });
  await putRecord(env.MEDIA, record);
  await db.setStatus(env.DB, id, status, now);

  return json({ ok: true, status });
};
