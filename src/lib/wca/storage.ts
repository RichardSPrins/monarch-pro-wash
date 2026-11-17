/**
 * R2 for assessment records and photos.
 *
 * The bucket is the site's existing media bucket, under its own `wca/` prefix.
 * It stays PRIVATE: nothing here ever hands out an r2.dev or bucket URL. Every
 * byte comes back through a Worker route that has already checked either the
 * owner session or the report token.
 *
 * RETENTION. `wca/` deliberately does not share the 90-day rule that
 * quote-photos/ has. These records are the baseline a plan customer is
 * re-scored against months later, so a 90-day sweep would delete the "before"
 * half of every comparison. See scripts/wca/set-lifecycle.mjs.
 */
import type { R2Bucket } from "@cloudflare/workers-types";
import { R2_PREFIX } from "./config";
import type { Assessment } from "./types";

export const recordKey = (id: string) => `${R2_PREFIX}${id}/assessment.json`;
export const photoKey = (id: string, photoId: string) =>
  `${R2_PREFIX}${id}/photos/${photoId}.jpg`;
export const pdfKey = (id: string) => `${R2_PREFIX}${id}/report.pdf`;

export async function putRecord(bucket: R2Bucket, record: Assessment): Promise<void> {
  await bucket.put(recordKey(record.id), JSON.stringify(record), {
    httpMetadata: { contentType: "application/json" },
    customMetadata: { kind: "wca-record", updated: record.updatedAt },
  });
}

export async function getRecord(bucket: R2Bucket, id: string): Promise<Assessment | null> {
  const obj = await bucket.get(recordKey(id));
  if (!obj) return null;
  try {
    return JSON.parse(await obj.text()) as Assessment;
  } catch {
    return null;
  }
}

export async function putPhoto(
  bucket: R2Bucket,
  id: string,
  photoId: string,
  body: ArrayBuffer | ReadableStream,
  contentType = "image/jpeg",
): Promise<void> {
  await bucket.put(photoKey(id, photoId), body as ArrayBuffer, {
    httpMetadata: { contentType },
    customMetadata: { kind: "wca-photo", assessment: id },
  });
}

export async function getPhoto(bucket: R2Bucket, id: string, photoId: string) {
  return await bucket.get(photoKey(id, photoId));
}

export async function putPdf(bucket: R2Bucket, id: string, body: ArrayBuffer): Promise<void> {
  await bucket.put(pdfKey(id), body, {
    httpMetadata: { contentType: "application/pdf" },
    customMetadata: { kind: "wca-pdf", assessment: id },
  });
}

export async function getPdf(bucket: R2Bucket, id: string) {
  return await bucket.get(pdfKey(id));
}

/** Delete every object for one assessment. Used by the prune script. */
export async function deleteAll(bucket: R2Bucket, id: string): Promise<number> {
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix: `${R2_PREFIX}${id}/`, cursor });
    const keys = listed.objects.map((o) => o.key);
    if (keys.length) {
      await bucket.delete(keys);
      deleted += keys.length;
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return deleted;
}
