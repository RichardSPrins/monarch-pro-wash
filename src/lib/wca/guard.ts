/**
 * The shared front door for every /tools/wca API route.
 *
 * Each route calls requireSession() first and returns its 401 unchanged. That
 * is deliberately boring: these routes write to R2 and send mail from the
 * business domain, so the check has to be impossible to forget and impossible
 * to get subtly different in one file out of nine.
 */
import { getEnv, type WcaEnv } from "./env";
import { readCookie, verifyCookie } from "./session";

/** noindex on the tool, its API and the report, per the brief. */
export const NOINDEX = { "X-Robots-Tag": "noindex, nofollow" } as const;

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...NOINDEX, ...headers },
  });
}

export interface Guarded {
  env: WcaEnv;
  ip: string;
}

/**
 * Returns the environment when the caller holds a valid owner session, or a
 * ready-made Response to return as-is.
 *
 * A missing WCA_PIN denies everything rather than allowing it. An unset secret
 * is a deployment that is not finished, and the safe reading of that is "no
 * access", not "no lock".
 */
export async function requireSession(request: Request): Promise<Guarded | Response> {
  const env = await getEnv();
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (!env.WCA_PIN) {
    return json({ ok: false, error: "not_configured" }, 503);
  }
  if (!(await verifyCookie(env.WCA_PIN, readCookie(request)))) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  return { env, ip };
}

export const isResponse = (v: unknown): v is Response => v instanceof Response;

/** Parse a JSON body without letting a malformed one throw into the route. */
export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}
