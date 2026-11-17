/**
 * Worker bindings and secrets, in one place.
 *
 * Imported dynamically from `cloudflare:workers` the same way /api/lead and
 * /api/photo-upload do it, because that module only exists inside the Worker
 * runtime and a static import breaks any non-Worker consumer, tests included.
 */
import type {
  D1Database,
  Fetcher,
  KVNamespace,
  R2Bucket,
} from "@cloudflare/workers-types";

export interface WcaEnv {
  DB?: D1Database;
  MEDIA?: R2Bucket;
  SESSION?: KVNamespace;
  /** Browser Rendering. Present only once the binding is declared and the
   *  account has it; every caller must treat it as optional. */
  BROWSER?: Fetcher;
  WCA_PIN?: string;
  WCA_REPLY_TO?: string;
  RESEND_API_KEY?: string;
  ZOLATO_API_KEY?: string;
  SITE_URL?: string;
}

export async function getEnv(): Promise<WcaEnv> {
  try {
    const mod = (await import("cloudflare:workers")) as unknown as { env: WcaEnv };
    return mod.env ?? {};
  } catch {
    // Not inside the Worker runtime (a unit test, a build-time import).
    return {};
  }
}

/** Absolute origin for links that leave the site: email, Zolato, PDFs. */
export function siteOrigin(env: WcaEnv, request?: Request): string {
  const configured = env.SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  if (request) return new URL(request.url).origin;
  return "https://www.monarchprowashidaho.com";
}
