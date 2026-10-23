/**
 * Photo upload for /photo-quote.
 *
 * Accepts up to MAX_FILES images, stores them in R2 under `quote-photos/`, and
 * returns the URLs to serve them back. The page then posts those URLs to
 * /api/lead as an ordinary field, so they ride into Zolato's custom_fields
 * with everything else and need no change to the lead pipeline.
 *
 * WHY NOT THE MEDIA BUCKET'S OWN ENDPOINT. /_emdash/api/media/file/<key> is
 * public and unauthenticated, verified. These are photographs of people's
 * houses, arriving on a lead that also carries their address, so they get their
 * own prefix and their own route rather than joining the site's public assets.
 *
 * Keys are random and unguessable. That is obscurity, not access control, and
 * is treated as adequate for a photo of a driveway rather than described as
 * more than it is. Retention is 90 days (see docs, and the privacy policy).
 *
 * THIS IS THE ONLY UNAUTHENTICATED ENDPOINT ON THE SITE THAT WRITES STORAGE,
 * so it is also the only place that currently rate limits: per IP, in the KV
 * namespace already bound for sessions, under a separate `rl:` prefix.
 */
import type { APIRoute } from "astro";

export const prerender = false;

const MAX_FILES = 4;
/** Per file. The page downscales to ~1600px first, which lands well under this;
 *  the cap is for anything that bypasses the page. */
const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const PREFIX = "quote-photos/";

/** Uploads allowed per IP per hour. Generous for a real visitor, useless to a script. */
const RATE_LIMIT = 12;
const RATE_WINDOW_S = 60 * 60;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

function ext(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/heic" || mime === "image/heif") return "heic";
  return "jpg";
}

export const POST: APIRoute = async ({ request }) => {
  let env: Record<string, any>;
  try {
    ({ env } = (await import("cloudflare:workers")) as { env: Record<string, any> });
  } catch {
    return json({ ok: false, error: "unavailable" }, 503);
  }

  const bucket = env.MEDIA;
  if (!bucket) return json({ ok: false, error: "storage_unavailable" }, 503);

  // Rate limit before reading the body, so a flood costs us nothing but a KV read.
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const kv = env.SESSION;
  if (kv) {
    const key = `rl:photo:${ip}`;
    const n = Number((await kv.get(key)) ?? 0);
    if (n >= RATE_LIMIT) return json({ ok: false, error: "rate_limited" }, 429);
    // Fixed window. A sliding window is not worth a second KV write here: the
    // worst case is 2x the limit across a boundary, which is still nothing.
    await kv.put(key, String(n + 1), { expirationTtl: RATE_WINDOW_S });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "invalid_body" }, 400);
  }

  // Same honeypot contract as every other form here.
  const trap = form.get("company_website");
  if (typeof trap === "string" && trap.trim()) return json({ ok: true, urls: [] });

  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return json({ ok: false, error: "no_files" }, 400);
  if (files.length > MAX_FILES) return json({ ok: false, error: "too_many_files" }, 400);

  const urls: string[] = [];
  for (const file of files) {
    if (file.size > MAX_BYTES) return json({ ok: false, error: "file_too_large" }, 413);
    if (!ALLOWED.has(file.type)) return json({ ok: false, error: "unsupported_type" }, 415);

    const key = `${PREFIX}${crypto.randomUUID()}.${ext(file.type)}`;
    try {
      await bucket.put(key, file.stream(), {
        httpMetadata: { contentType: file.type },
        // Read back by the serving route; also a marker for the lifecycle rule.
        customMetadata: { uploaded: new Date().toISOString(), kind: "quote-photo" },
      });
    } catch (err) {
      console.error("[photo-upload] put failed:", (err as Error)?.message);
      return json({ ok: false, error: "store_failed" }, 502);
    }
    urls.push(`/photos/${key.slice(PREFIX.length)}`);
  }

  console.info("[photo-upload]", JSON.stringify({ ip, count: urls.length }));
  return json({ ok: true, urls });
};
