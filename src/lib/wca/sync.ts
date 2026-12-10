/**
 * Pushing an assessment into Zolato: find or create the customer, then send
 * the card.
 *
 * A FAILURE HERE MUST NEVER BLOCK THE CUSTOMER EMAIL. The customer-facing
 * artefact is the report and the message that carries its link. Zolato is the
 * owner's own bookkeeping. So every caller runs the email first and treats
 * this as something that can fail loudly and be retried from a button.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { ZOLATO_BRAND, ZOLATO_SOURCE } from "./config";
import * as db from "./db";
import {
  createLead,
  lookupCustomer,
  upsertAssessment,
  ZolatoError,
  type LookupEstimate,
} from "./zolato";
import type { Assessment } from "./types";
import { buildZolatoData, selectedServices, zolatoTitle } from "./view";

export interface AmbiguousCustomer {
  id: string;
  name: string;
}

export interface SyncOutcome {
  ok: boolean;
  status: db.SyncStatus;
  customerId?: string;
  estimates?: LookupEstimate[];
  /** Set on a 409: more than one customer matched and Zolato guessed nothing. */
  needsPick?: AmbiguousCustomer[];
  error?: string;
  cardStatus?: "created" | "updated";
}

/**
 * Resolve the Zolato customer for this assessment.
 *
 * Lookup order is email then phone, because email is the stronger identifier
 * and a household often shares one phone number. A 404 on both means this is a
 * new customer and the lead endpoint creates them.
 */
async function resolveCustomer(
  key: string,
  a: Assessment,
  reportUrl: string,
  known: string | null,
): Promise<{ id: string; estimates?: LookupEstimate[] } | { pick: AmbiguousCustomer[] }> {
  if (known) return { id: known };

  for (const by of [
    a.customer.email ? { email: a.customer.email } : null,
    a.customer.phone ? { phone: a.customer.phone } : null,
  ]) {
    if (!by) continue;
    try {
      const found = await lookupCustomer(key, by);
      return { id: found.customer.id, estimates: found.estimates };
    } catch (err) {
      if (!(err instanceof ZolatoError)) throw err;
      if (err.status === 409 && err.code === "ambiguous") {
        const body = err.body as { customers?: AmbiguousCustomer[] } | null;
        return { pick: body?.customers ?? [] };
      }
      if (err.status !== 404) throw err;
      // 404 on this identifier: fall through and try the next one.
    }
  }

  // Nobody matched. Create the lead, which creates the customer.
  const lead = await createLead(key, {
    name: a.customer.name,
    email: a.customer.email || undefined,
    phone: a.customer.phone || undefined,
    address: a.customer.address || undefined,
    services: selectedServices(a).map((s) => s.name),
    message: `Window Care Assessment ${a.id}. Report: ${reportUrl}`,
    source: ZOLATO_SOURCE,
    brand: ZOLATO_BRAND,
    // Tags, not just the brand field. The campaign audience builder filters on
    // tags and on source, but it has no brand filter at all, so a lead that
    // carries the brand only as a field cannot be reached from a campaign.
    // Every other site source gets this in src/pages/api/lead.ts; the WCA tool
    // posts straight to Zolato and so has to add it itself. Service tags are
    // deliberately absent: the assessment's service names are display strings
    // and would need mapping to the site's slugs before `svc:` could be
    // trusted to match what the forms send.
    tags: [ZOLATO_BRAND, "src:wca"],
    // Makes a retry idempotent: a second attempt comes back as "duplicate"
    // rather than creating a second lead for the same visit.
    external_id: a.id,
    // Consent is transmitted ONLY when the box was actually ticked, and the
    // text is the exact constant the customer was shown. Sending it otherwise
    // would be recording a permission nobody gave.
    ...(a.consent.checked
      ? {
          consent: {
            ...(a.customer.phone ? { sms: true } : {}),
            ...(a.customer.email ? { email: true } : {}),
            text: a.consent.text,
          },
        }
      : {}),
  });
  return { id: lead.id };
}

export async function syncAssessment(
  database: D1Database,
  key: string,
  a: Assessment,
  row: db.AssessmentRow,
  reportUrl: string,
  pdfUrl: string | null,
): Promise<SyncOutcome> {
  const now = new Date().toISOString();
  try {
    const resolved = await resolveCustomer(key, a, reportUrl, row.zolato_customer_id);
    if ("pick" in resolved) {
      return { ok: false, status: row.zolato_sync_status, needsPick: resolved.pick };
    }

    const res = await upsertAssessment(key, {
      customer_id: resolved.id,
      external_id: a.id,
      title: zolatoTitle(a),
      assessed_at: new Date(`${a.assessedOn}T12:00:00Z`).toISOString(),
      ...(pdfUrl ? { pdf_url: pdfUrl } : {}),
      ...(row.zolato_estimate_number ? { estimate_number: row.zolato_estimate_number } : {}),
      data: buildZolatoData(a, reportUrl),
    });

    await db.patchSync(
      database,
      a.id,
      {
        zolato_customer_id: resolved.id,
        zolato_sync_status: "synced",
        zolato_synced_at: now,
        zolato_last_error: null,
      },
      now,
    );

    return {
      ok: true,
      status: "synced",
      customerId: resolved.id,
      estimates: resolved.estimates,
      cardStatus: res.status,
    };
  } catch (err) {
    const message = err instanceof ZolatoError ? err.plain : ((err as Error)?.message ?? "Sync failed.");
    await db.patchSync(
      database,
      a.id,
      { zolato_sync_status: "failed", zolato_last_error: message.slice(0, 500) },
      now,
    );
    return { ok: false, status: "failed", error: message };
  }
}
