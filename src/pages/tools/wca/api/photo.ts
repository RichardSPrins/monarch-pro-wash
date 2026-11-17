/**
 * Photo upload and owner-side preview.
 *
 *   POST  multipart with `file`, `assessment` and `area`  -> { id }
 *   GET   ?a=<assessment>&p=<photoId>                      -> the image
 *
 * The preview is here rather than on the report route because the tool must be
 * able to show a photo before a report has ever been opened, and because the
 * owner's access is his session, not a token. Customers get the same bytes
 * through /r/<token>/photos/<id>.jpg, which checks the token instead.
 *
 * The browser has already resized to the long edge in config and re-encoded as
 * JPEG, which also strips EXIF, so no GPS from a customer's house is stored.
 * The size cap here is for anything that bypasses the page.
 */
import type { APIRoute } from "astro";
import * as db from "@/lib/wca/db";
import { PHOTO_MAX_BYTES } from "@/lib/wca/config";
import { isResponse, json, NOINDEX, requireSession } from "@/lib/wca/guard";
import { ASSESSMENT_ID_RE, newPhotoId, PHOTO_ID_RE } from "@/lib/wca/ids";
import { getPhoto, putPhoto } from "@/lib/wca/storage";
import { ALL_AREAS, type AreaKey } from "@/lib/wca/types";

export const prerender = false;

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export const POST: APIRoute = async ({ request }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.MEDIA || !env.DB) return json({ ok: false, error: "storage_unavailable" }, 503);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "invalid_body" }, 400);
  }

  const assessment = String(form.get("assessment") ?? "");
  const area = String(form.get("area") ?? "") as AreaKey;
  const file = form.get("file");

  if (!ASSESSMENT_ID_RE.test(assessment)) return json({ ok: false, error: "bad_id" }, 400);
  if (!ALL_AREAS.includes(area)) return json({ ok: false, error: "bad_area" }, 400);
  if (!(file instanceof File) || file.size === 0) return json({ ok: false, error: "no_file" }, 400);
  if (file.size > PHOTO_MAX_BYTES) return json({ ok: false, error: "file_too_large" }, 413);
  if (!ALLOWED.has(file.type)) return json({ ok: false, error: "unsupported_type" }, 415);

  // The assessment has to exist first, so an upload cannot create storage under
  // an id nothing points at.
  if (!(await db.findById(env.DB, assessment))) {
    return json({ ok: false, error: "not_found" }, 404);
  }

  const id = newPhotoId();
  try {
    await putPhoto(env.MEDIA, assessment, id, await file.arrayBuffer(), "image/jpeg");
  } catch (err) {
    console.error("[wca/photo] put failed:", (err as Error)?.message);
    return json({ ok: false, error: "store_failed" }, 502);
  }
  return json({ ok: true, id, area });
};

export const GET: APIRoute = async ({ request, url }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.MEDIA) return json({ ok: false, error: "storage_unavailable" }, 503);

  const a = url.searchParams.get("a") ?? "";
  const p = url.searchParams.get("p") ?? "";
  if (!ASSESSMENT_ID_RE.test(a) || !PHOTO_ID_RE.test(p)) {
    return new Response("Not found", { status: 404, headers: NOINDEX });
  }

  const obj = await getPhoto(env.MEDIA, a, p);
  if (!obj) return new Response("Not found", { status: 404, headers: NOINDEX });

  return new Response(obj.body as unknown as BodyInit, {
    headers: {
      "Content-Type": obj.httpMetadata?.contentType ?? "image/jpeg",
      "Cache-Control": "private, max-age=3600",
      ...NOINDEX,
    },
  });
};
