/**
 * Serve a customer-submitted quote photo.
 *
 * Deliberately NOT the EmDash media endpoint, which is public and serves the
 * site's own assets. These are photographs of people's houses attached to a
 * lead that also carries their address, so they live under their own prefix
 * and come out through here.
 *
 * Access is by unguessable key. That is obscurity rather than authorisation,
 * and the honest reason it is acceptable is that Richard opens these from a
 * link on a CRM record days after the fact, which rules out a short-lived
 * signed URL without a lot of machinery. Mitigations that do apply: the key is
 * a v4 UUID, the response is noindex and never cached by shared caches, and
 * objects are deleted after 90 days.
 */
import type { APIRoute } from "astro";

export const prerender = false;

const PREFIX = "quote-photos/";
/** A UUID plus a known extension. Anything else is not a key we issued. */
const KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|heic)$/i;

export const GET: APIRoute = async ({ params }) => {
  const key = params.key ?? "";
  // Validate the shape before touching storage: no traversal, no probing.
  if (!KEY_RE.test(key)) return new Response("Not found", { status: 404 });

  let env: Record<string, any>;
  try {
    ({ env } = (await import("cloudflare:workers")) as { env: Record<string, any> });
  } catch {
    return new Response("Unavailable", { status: 503 });
  }
  const bucket = env.MEDIA;
  if (!bucket) return new Response("Unavailable", { status: 503 });

  const obj = await bucket.get(PREFIX + key);
  if (!obj) return new Response("Not found", { status: 404 });

  return new Response(obj.body, {
    headers: {
      "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream",
      // Private: a shared cache must not hold someone's property photo.
      "Cache-Control": "private, max-age=3600",
      "X-Robots-Tag": "noindex, noimageindex",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'",
    },
  });
};
