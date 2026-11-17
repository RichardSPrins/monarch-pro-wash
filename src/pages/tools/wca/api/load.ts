/**
 * Load one assessment, or search past ones.
 *
 *   ?id=WCA-...   the full record plus its index row and report link
 *   ?q=...        past assessments by id, name, email or phone
 *
 * The search exists so a plan customer can be re-scored months later against
 * what was found the first time, which is the whole point of keeping these for
 * two years rather than ninety days.
 */
import type { APIRoute } from "astro";
import * as db from "@/lib/wca/db";
import { siteOrigin } from "@/lib/wca/env";
import { isResponse, json, requireSession } from "@/lib/wca/guard";
import { ASSESSMENT_ID_RE } from "@/lib/wca/ids";
import { getRecord } from "@/lib/wca/storage";

export const prerender = false;

export const GET: APIRoute = async ({ request, url }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.DB || !env.MEDIA) return json({ ok: false, error: "storage_unavailable" }, 503);

  const origin = siteOrigin(env, request);
  const id = url.searchParams.get("id");

  if (id) {
    if (!ASSESSMENT_ID_RE.test(id)) return json({ ok: false, error: "bad_id" }, 400);
    const row = await db.findById(env.DB, id);
    if (!row) return json({ ok: false, error: "not_found" }, 404);
    const record = await getRecord(env.MEDIA, id);
    if (!record) return json({ ok: false, error: "not_found" }, 404);
    return json({
      ok: true,
      assessment: record,
      row: {
        status: row.status,
        zolato_customer_id: row.zolato_customer_id,
        zolato_estimate_number: row.zolato_estimate_number,
        zolato_sync_status: row.zolato_sync_status,
        zolato_synced_at: row.zolato_synced_at,
        zolato_last_error: row.zolato_last_error,
        zolato_photos_sent: JSON.parse(row.zolato_photos_sent || "[]") as string[],
        sent_at: row.sent_at,
      },
      reportUrl: `${origin}/r/${row.report_token}`,
    });
  }

  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 2) return json({ ok: true, results: [] });

  const rows = await db.search(env.DB, q);
  return json({
    ok: true,
    results: rows.map((r) => ({
      id: r.id,
      name: r.customer_name,
      address: r.address,
      email: r.email,
      phone: r.phone,
      assessedOn: r.assessed_on,
      status: r.status,
      syncStatus: r.zolato_sync_status,
    })),
  });
};
