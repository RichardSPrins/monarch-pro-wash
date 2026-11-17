/**
 * Owner access to /tools/wca.
 *
 * WHY THIS IS SERVER-CHECKED AND NOT A CLIENT GUARD.
 * These routes upload files into R2 and send email from the business domain.
 * A PIN box that only hides the form would leave both of those open to anyone
 * who opened devtools. So the PIN is compared in the Worker, every API route
 * calls requireSession() before it does anything, and the page renders the form
 * only once the cookie verifies.
 *
 * The cookie is a signed statement of expiry, not a session record: there is no
 * server-side session store to keep, and nothing in the cookie is secret. It
 * cannot be forged without WCA_PIN, and it cannot be extended by editing it,
 * because the expiry is inside the signed payload.
 */
import type { KVNamespace } from "@cloudflare/workers-types";
import { PIN_LOCK_S, PIN_MAX_ATTEMPTS, PIN_WINDOW_S, SESSION_HOURS } from "./config";

export const COOKIE_NAME = "wca_session";
/** Scoped to the tool. The report routes are opened by customers and are
 *  token-checked instead, so they must not see this cookie at all. */
export const COOKIE_PATH = "/tools/wca";

const enc = new TextEncoder();

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time compare, so neither the PIN nor the signature leaks by timing. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** `<expiry-ms>.<hmac>`. The expiry is signed, so it cannot be pushed out. */
export async function mintCookie(pin: string, now = Date.now()): Promise<string> {
  const exp = String(now + SESSION_HOURS * 60 * 60 * 1000);
  return `${exp}.${await hmac(pin, exp)}`;
}

export async function verifyCookie(
  pin: string,
  value: string | undefined,
  now = Date.now(),
): Promise<boolean> {
  if (!value) return false;
  const dot = value.lastIndexOf(".");
  if (dot < 1) return false;
  const exp = value.slice(0, dot);
  const sig = value.slice(dot + 1);
  if (!/^\d{10,16}$/.test(exp)) return false;
  if (Number(exp) <= now) return false;
  return timingSafeEqual(sig, await hmac(pin, exp));
}

export function cookieHeader(value: string): string {
  const maxAge = SESSION_HOURS * 60 * 60;
  return `${COOKIE_NAME}=${value}; Path=${COOKIE_PATH}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

export function clearCookieHeader(): string {
  return `${COOKIE_NAME}=; Path=${COOKIE_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}

export function readCookie(request: Request): string | undefined {
  const raw = request.headers.get("cookie");
  if (!raw) return undefined;
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === COOKIE_NAME) return rest.join("=");
  }
  return undefined;
}

/* --------------------------------------------------------------------------
 * Attempt limiting
 *
 * Five wrong PINs in ten minutes locks the IP for fifteen. Stored in the KV
 * namespace already bound for sessions, under its own prefix, the same way
 * /api/photo-upload limits uploads. A fixed window is enough here: the worst
 * case across a boundary is ten attempts, which is still far short of useful
 * against a PIN that is not four digits.
 * ------------------------------------------------------------------------ */

interface AttemptState {
  fails: number;
  lockedUntil: number;
}

const attemptKey = (ip: string) => `rl:wcapin:${ip}`;

export async function isLocked(kv: KVNamespace | undefined, ip: string, now = Date.now()) {
  if (!kv) return false;
  const raw = await kv.get(attemptKey(ip));
  if (!raw) return false;
  const state = JSON.parse(raw) as AttemptState;
  return state.lockedUntil > now;
}

/** Call on a wrong PIN. Returns true once the IP has been locked out. */
export async function recordFailure(
  kv: KVNamespace | undefined,
  ip: string,
  now = Date.now(),
): Promise<boolean> {
  if (!kv) return false;
  const raw = await kv.get(attemptKey(ip));
  const state: AttemptState = raw ? (JSON.parse(raw) as AttemptState) : { fails: 0, lockedUntil: 0 };
  state.fails += 1;
  const locked = state.fails >= PIN_MAX_ATTEMPTS;
  if (locked) state.lockedUntil = now + PIN_LOCK_S * 1000;
  await kv.put(attemptKey(ip), JSON.stringify(state), {
    expirationTtl: locked ? PIN_LOCK_S : PIN_WINDOW_S,
  });
  return locked;
}

/** Call on a correct PIN, so a slip earlier in the window is forgiven. */
export async function clearFailures(kv: KVNamespace | undefined, ip: string) {
  if (kv) await kv.delete(attemptKey(ip));
}
