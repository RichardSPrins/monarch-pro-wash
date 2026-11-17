/**
 * One photo from a report, checked by the report token.
 *
 * This is the only public way a photo of a customer's house leaves the bucket,
 * and it is also the URL handed to Zolato so it can take its own copy. So the
 * token is checked on every request, not only on the page that embeds these:
 * a wrong token, or a link that has been turned off, is a 404 here exactly as
 * it is on the report itself.
 *
 * `private` caching keeps the image out of any shared cache between here and
 * the customer.
 */
import type { APIRoute } from "astro";
import * as db from "@/lib/wca/db";
import { getEnv } from "@/lib/wca/env";
import { PHOTO_ID_RE, TOKEN_RE } from "@/lib/wca/ids";
import { getPhoto } from "@/lib/wca/storage";

export const prerender = false;

const NOT_FOUND = () =>
  new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } });

export const GET: APIRoute = async ({ params }) => {
  const token = params.token ?? "";
  // The filename carries a .jpg so the URL looks like what it is, and so
  // Zolato's downloader has an extension to go on.
  const photoId = (params.photo ?? "").replace(/\.jpe?g$/i, "");

  if (!TOKEN_RE.test(token) || !PHOTO_ID_RE.test(photoId)) return NOT_FOUND();

  const env = await getEnv();
  if (!env.DB || !env.MEDIA) return NOT_FOUND();

  const row = await db.findByToken(env.DB, token);
  if (!row || row.status === "link_off") return NOT_FOUND();

  const obj = await getPhoto(env.MEDIA, row.id, photoId);
  if (!obj) return NOT_FOUND();

  return new Response(obj.body as unknown as BodyInit, {
    headers: {
      "Content-Type": obj.httpMetadata?.contentType ?? "image/jpeg",
      "Cache-Control": "private, max-age=3600",
      "X-Robots-Tag": "noindex, noimageindex, nofollow",
    },
  });
};
