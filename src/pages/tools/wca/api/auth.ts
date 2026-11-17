/**
 * PIN exchange for the Window Care Assessment tool.
 *
 * The PIN is compared in the Worker against the WCA_PIN secret, in constant
 * time, and a correct one mints a signed 12-hour cookie. Nothing about the PIN
 * reaches the browser, and the cookie carries no authority beyond its own
 * signed expiry.
 *
 * Wrong PINs are rate limited per IP: five in ten minutes locks that IP for
 * fifteen. A locked IP gets the same 429 whether or not the PIN was right, so
 * the lock cannot be used as an oracle.
 */
import type { APIRoute } from "astro";
import { getEnv } from "@/lib/wca/env";
import { json, NOINDEX } from "@/lib/wca/guard";
import {
  clearCookieHeader,
  clearFailures,
  cookieHeader,
  isLocked,
  mintCookie,
  readCookie,
  recordFailure,
  timingSafeEqual,
  verifyCookie,
} from "@/lib/wca/session";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const env = await getEnv();
  if (!env.WCA_PIN) return json({ ok: false, error: "not_configured" }, 503);

  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (await isLocked(env.SESSION, ip)) {
    return json({ ok: false, error: "locked" }, 429);
  }

  let pin = "";
  try {
    pin = String(((await request.json()) as { pin?: unknown })?.pin ?? "");
  } catch {
    return json({ ok: false, error: "invalid_body" }, 400);
  }

  if (!pin || !timingSafeEqual(pin, env.WCA_PIN)) {
    const locked = await recordFailure(env.SESSION, ip);
    return json({ ok: false, error: locked ? "locked" : "wrong_pin" }, locked ? 429 : 401);
  }

  await clearFailures(env.SESSION, ip);
  return json({ ok: true }, 200, { "Set-Cookie": cookieHeader(await mintCookie(env.WCA_PIN)) });
};

/** Lets the page ask whether the cookie it already holds is still good. */
export const GET: APIRoute = async ({ request }) => {
  const env = await getEnv();
  if (!env.WCA_PIN) return json({ ok: false, error: "not_configured" }, 503);
  const ok = await verifyCookie(env.WCA_PIN, readCookie(request));
  return json({ ok }, ok ? 200 : 401);
};

export const DELETE: APIRoute = async () =>
  new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json", ...NOINDEX, "Set-Cookie": clearCookieHeader() },
  });
