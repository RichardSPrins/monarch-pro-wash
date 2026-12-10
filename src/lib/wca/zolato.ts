/**
 * Zolato public API client for the Window Care Assessment tool.
 *
 * SERVER ONLY. The API sends no CORS headers and the key is a bearer
 * credential, so every call goes from the Worker. Never import this from a
 * client island.
 *
 * WHAT THIS TALKS TO (verified live 2026-11-16):
 *   GET  /api/public/v1/me                 key check, brand list
 *   GET  /api/public/v1/customers/lookup   find a customer and their estimates
 *   POST /api/public/v1/leads              create the customer when lookup 404s
 *   POST /api/public/v1/assessments        the assessment card (create/update)
 *   POST /api/public/v1/estimates/photos   attach photos to an estimate
 *
 * BODY SIZE. The published limits say 16 KB per request, and separately that an
 * assessment's `data` may be 32 KB. Those cannot both be true, so it was
 * tested: a 20 KB body to /assessments was validated rather than rejected with
 * 413. So assessments get the 32 KB allowance and everything else is kept under
 * 16 KB. If that ever changes, a 413 is the symptom.
 *
 * NO PRICES cross this boundary. The payload carries service names, SKUs and
 * quantities. Pricing is Zolato's side of the line.
 */

const BASE = "https://zolato.ai/api/public/v1";

/** Retryable per the published table. Everything else is a fault in our request. */
const RETRYABLE = new Set([429, 500, 503]);
const MAX_ATTEMPTS = 3;

export class ZolatoError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;
  /** The parsed body, so a 409 can hand back its `customers` or `estimates`. */
  readonly body: unknown;

  constructor(status: number, code: string, message: string, body: unknown, fields?: Record<string, string>) {
    super(message);
    this.name = "ZolatoError";
    this.status = status;
    this.code = code;
    this.body = body;
    this.fields = fields;
  }

  /** Plain words for the owner, who is standing in someone's driveway. */
  get plain(): string {
    switch (this.code) {
      case "estimate_closed":
        return "That estimate has already been accepted, so photos cannot be added to it.";
      case "ambiguous":
        return "More than one record matches. Pick the right one.";
      case "not_found":
        return "Zolato has no matching record.";
      case "no_open_estimate":
        return "That customer has no open estimate yet.";
      case "unauthorized":
        return "The Zolato key was rejected. Check ZOLATO_API_KEY.";
      case "rate_limited":
        return "Zolato is rate limiting. Try the sync again in a minute.";
      default:
        return this.message || "Zolato returned an error.";
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface RequestOpts {
  method?: "GET" | "POST";
  body?: unknown;
  /** Overridable so tests do not wait. */
  sleepFn?: (ms: number) => Promise<unknown>;
}

async function request<T>(
  key: string,
  path: string,
  { method = "GET", body, sleepFn = sleep }: RequestOpts = {},
): Promise<T> {
  let lastErr: ZolatoError | null = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (res.ok) return parsed as T;

    const err = parsed as { error?: { code?: string; message?: string; fields?: Record<string, string> } } | null;
    lastErr = new ZolatoError(
      res.status,
      err?.error?.code ?? `http_${res.status}`,
      err?.error?.message ?? `Zolato returned ${res.status}.`,
      parsed,
      err?.error?.fields,
    );

    if (!RETRYABLE.has(res.status) || attempt === MAX_ATTEMPTS) throw lastErr;

    // Honour Retry-After when it is given, otherwise back off. The header is
    // read as a string first on purpose: Number(null) is 0, so testing the
    // parsed number alone would treat a MISSING header as "retry immediately"
    // and remove the backoff entirely. Both paths are capped, because a sync
    // must not sit on the owner's phone for a minute while a customer waits.
    const header = res.headers.get("retry-after");
    const retryAfter = header === null ? NaN : Number(header);
    const waitMs = Number.isFinite(retryAfter) && retryAfter >= 0
      ? Math.min(retryAfter, 10) * 1000
      : Math.min(2 ** attempt, 8) * 1000;
    await sleepFn(waitMs);
  }

  throw lastErr ?? new ZolatoError(0, "unknown", "Zolato request failed.", null);
}

/* ---------------------------------------------------------------- me ---- */

export interface MeResponse {
  company: string;
  default_source: string;
  brands: { id: string; name: string; main: boolean }[];
}

export const me = (key: string) => request<MeResponse>(key, "/me");

/* ------------------------------------------------------------ lookup ---- */

export interface LookupEstimate {
  id: string;
  number: string;
  status: string;
}

export interface LookupResponse {
  customer: { id: string; name: string };
  matched_by: string;
  estimates: LookupEstimate[];
}

/**
 * Find a customer. Exactly one identifier is sent, because the API takes the
 * first one it recognises in a fixed order and sending several makes the match
 * depend on that order rather than on intent.
 */
export function lookupCustomer(
  key: string,
  by: { customer_id?: string; external_id?: string; email?: string; phone?: string },
): Promise<LookupResponse> {
  const entries = Object.entries(by).filter(([, v]) => v);
  if (entries.length !== 1) {
    throw new ZolatoError(0, "invalid_request", "Look a customer up by exactly one identifier.", null);
  }
  const [field, value] = entries[0];
  return request<LookupResponse>(key, `/customers/lookup?${field}=${encodeURIComponent(String(value))}`);
}

/* -------------------------------------------------------------- leads ---- */

export interface LeadInput {
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  services?: string[];
  message?: string;
  source?: string;
  brand?: string;
  /** Real CRM tags, accepted on POST /leads since 2026-12-09. */
  tags?: string[];
  external_id?: string;
  consent?: { sms?: boolean; email?: boolean; text: string };
}

export interface LeadResponse {
  id: string;
  status: "created" | "merged" | "duplicate";
  brand?: { id: string | null; name: string } | null;
}

/** Leads are held to the 16 KB request limit, so the message is trimmed here. */
export function createLead(key: string, input: LeadInput): Promise<LeadResponse> {
  const body: Record<string, unknown> = { ...input };
  if (typeof body.message === "string" && body.message.length > 4000) {
    body.message = `${(body.message as string).slice(0, 3997)}...`;
  }
  for (const k of Object.keys(body)) {
    const v = body[k];
    if (v === undefined || v === null || v === "") delete body[k];
  }
  return request<LeadResponse>(key, "/leads", { method: "POST", body });
}

/* -------------------------------------------------------- assessments ---- */

export interface AssessmentInput {
  customer_id?: string;
  email?: string;
  phone?: string;
  lead_external_id?: string;
  estimate_number?: string;
  external_id: string;
  title: string;
  pdf_url?: string;
  assessed_at?: string;
  data?: Record<string, unknown>;
}

export interface AssessmentResponse {
  id: string;
  status: "created" | "updated";
  customer_id: string;
  estimate_id?: string | null;
}

/** 32 KB for `data`, measured the way the API measures it. */
export const ASSESSMENT_DATA_MAX = 32 * 1024;

export function dataSize(data: Record<string, unknown>): number {
  return new TextEncoder().encode(JSON.stringify(data)).length;
}

/**
 * Send the assessment card. Resending the same `external_id` updates the same
 * card, which is how an edit after sending reaches Zolato without creating a
 * second record.
 *
 * `pdf_url` is dropped and the call retried once if Zolato rejects it. Until
 * the server-rendered PDF exists we send the report page link there, and a
 * future tightening of that field should degrade rather than lose the card.
 * The link is also in `data.Report`, so nothing is lost either way.
 */
export async function upsertAssessment(
  key: string,
  input: AssessmentInput,
): Promise<AssessmentResponse> {
  const body: Record<string, unknown> = { ...input };
  for (const k of Object.keys(body)) {
    const v = body[k];
    if (v === undefined || v === null || v === "") delete body[k];
  }
  try {
    return await request<AssessmentResponse>(key, "/assessments", { method: "POST", body });
  } catch (err) {
    const rejectedPdf =
      err instanceof ZolatoError && err.status === 422 && body.pdf_url && err.fields?.pdf_url;
    if (!rejectedPdf) throw err;
    delete body.pdf_url;
    return await request<AssessmentResponse>(key, "/assessments", { method: "POST", body });
  }
}

/* --------------------------------------------------- estimate photos ---- */

export interface PhotoAttachResponse {
  estimate_id: string;
  estimate_number: string;
  photos: { attached: number; failed: { url: string; reason: string }[] };
}

/** Ten links per call is the published cap, so callers chunk before this. */
export const PHOTOS_PER_CALL = 10;

export function attachEstimatePhotos(
  key: string,
  by: { estimate_id?: string; estimate_number?: string; external_id?: string },
  photoUrls: string[],
): Promise<PhotoAttachResponse> {
  const entries = Object.entries(by).filter(([, v]) => v);
  if (entries.length !== 1) {
    throw new ZolatoError(0, "invalid_request", "Name the estimate by exactly one identifier.", null);
  }
  if (photoUrls.length === 0 || photoUrls.length > PHOTOS_PER_CALL) {
    throw new ZolatoError(0, "invalid_request", `Send 1 to ${PHOTOS_PER_CALL} photo links.`, null);
  }
  return request<PhotoAttachResponse>(key, "/estimates/photos", {
    method: "POST",
    body: { [entries[0][0]]: entries[0][1], photo_urls: photoUrls },
  });
}

/** Split a photo list into calls of at most ten. */
export function chunkPhotos<T>(items: T[], size = PHOTOS_PER_CALL): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
