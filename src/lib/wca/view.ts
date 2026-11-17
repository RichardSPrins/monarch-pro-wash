/**
 * Everything derived from a saved assessment: the report's view model, the
 * Zolato payload, the clipboard text and the email body.
 *
 * PURE. One evaluation feeds all four, so the services on the report, the SKUs
 * in Zolato, the lines in the clipboard text and the link in the email cannot
 * disagree with each other. Tests assert that none of them contains a "$".
 */
import { BUSINESS_NAME, OWNER_NAME, PHONE_DISPLAY, WEBSITE_DISPLAY } from "./config";
import { evaluate, PLAN_NOTE, type Recommendation } from "./recommend";
import {
  AREA_LABEL,
  ALL_AREAS,
  QUICK_AREAS,
  RATING_LABEL,
  WINDOW_AREAS,
  PLAN_LABEL,
  type Assessment,
  type AreaKey,
  type Photo,
  type Rating,
  type SelectedService,
} from "./types";

/** The two lines that must appear verbatim on every report. */
export const PRICE_LINE =
  "Your price comes in a separate written estimate. Nothing is scheduled until you approve it.";
export const MONARCH_STANDARD =
  "The goal is a full, thorough clean on the first visit. If any surface we cleaned is not right, tell us and we come back to make it right. No fine print and no runaround.";
export const FOOTER_LINE = `Prepared by ${OWNER_NAME}, owner · Insured`;

export interface ScoreRow {
  area: AreaKey;
  label: string;
  rating: Rating | null;
  ratingLabel: string;
  note: string;
  /** Set on a re-score, so the report can show "Watch to Good". */
  previous: Rating | null;
  previousLabel: string | null;
}

export interface PhotoRow extends Photo {
  areaLabel: string;
  /** Caption as printed: the area, then the owner's own words. */
  display: string;
}

export interface ReportView {
  id: string;
  customerName: string;
  address: string;
  assessedOn: string;
  windows: ScoreRow[];
  quickLook: ScoreRow[];
  photos: PhotoRow[];
  services: SelectedService[];
  advisories: { area: AreaKey; label: string; text: string }[];
  planLabel: string;
  planNote: string;
  isUpdated: boolean;
  updatedOn: string | null;
}

/** Recommendations the owner actually ticked, with their edited reasons. */
export function selectedServices(a: Assessment): SelectedService[] {
  const { recommendations } = evaluate(a.counts, a.scores, a.choices, a.customer.stories);
  const picked = new Set(a.selected);
  return recommendations
    .filter((r) => picked.has(r.key) && !r.blockedBy)
    .map((r) => ({
      key: r.key,
      name: r.name,
      sku: r.sku,
      quantity: r.quantity,
      why: (a.whyOverrides[r.key] ?? r.why).trim() || r.why,
    }));
}

/** Recommendations with the owner's state applied, for the tool's own list. */
export function recommendationsFor(a: Assessment): Recommendation[] {
  return evaluate(a.counts, a.scores, a.choices, a.customer.stories).recommendations;
}

function row(a: Assessment, area: AreaKey): ScoreRow {
  const score = a.scores[area] ?? { rating: null, note: "" };
  const previous = a.previousScores?.[area] ?? null;
  return {
    area,
    label: AREA_LABEL[area],
    rating: score.rating,
    ratingLabel: score.rating ? RATING_LABEL[score.rating] : "",
    note: score.note?.trim() ?? "",
    previous,
    previousLabel: previous ? RATING_LABEL[previous] : null,
  };
}

export function buildReportView(a: Assessment): ReportView {
  const { advisories } = evaluate(a.counts, a.scores, a.choices, a.customer.stories);
  // Photos print in score order, so the report reads in the same sequence the
  // scores do rather than in upload order.
  const order = new Map(ALL_AREAS.map((k, i) => [k, i]));
  const photos = [...a.photos]
    .sort((x, y) => (order.get(x.area) ?? 99) - (order.get(y.area) ?? 99))
    .map((p) => ({
      ...p,
      areaLabel: AREA_LABEL[p.area],
      display: p.caption?.trim() ? `${AREA_LABEL[p.area]}, ${p.caption.trim()}` : AREA_LABEL[p.area],
    }));

  const edited = a.changeLog.some((c) => c.note.startsWith("Edited after sending"));

  return {
    id: a.id,
    customerName: a.customer.name,
    address: a.customer.address,
    assessedOn: a.assessedOn,
    windows: WINDOW_AREAS.map((k) => row(a, k)),
    quickLook: QUICK_AREAS.map((k) => row(a, k)),
    photos,
    services: selectedServices(a),
    advisories: advisories.map((v) => ({ ...v, label: AREA_LABEL[v.area] })),
    planLabel: PLAN_LABEL[a.plan],
    planNote: PLAN_NOTE,
    isUpdated: a.status !== "draft" && edited,
    updatedOn: edited ? a.updatedAt.slice(0, 10) : null,
  };
}

/** "Nov 12, 2026" from "2026-11-12", without pulling in a date library. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function prettyDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

export function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] || "there";
}

const COUNT_LABELS: [keyof Assessment["counts"], string][] = [
  ["standardIO", "Standard, inside and out"],
  ["standardExt", "Standard, exterior only"],
  ["large", "Large or picture"],
  ["upper", "Upper-story"],
  ["extraPanes", "Extra panes"],
  ["skylights", "Skylights"],
];

/**
 * The `data` object for the Zolato assessment card.
 *
 * One level of nesting only, because Zolato renders that as "Windows > Glass"
 * and anything deeper would be flattened into something unreadable. Empty
 * notes and zero counts are left out so the card shows what was found rather
 * than a wall of blanks.
 */
export function buildZolatoData(a: Assessment, reportUrl: string): Record<string, unknown> {
  const windows: Record<string, string> = {};
  for (const k of WINDOW_AREAS) {
    const r = a.scores[k]?.rating;
    if (r) windows[AREA_LABEL[k]] = RATING_LABEL[r];
  }
  const quick: Record<string, string> = {};
  for (const k of QUICK_AREAS) {
    const r = a.scores[k]?.rating;
    if (r) quick[AREA_LABEL[k]] = RATING_LABEL[r];
  }
  const notes: Record<string, string> = {};
  for (const k of ALL_AREAS) {
    const n = a.scores[k]?.note?.trim();
    if (n) notes[AREA_LABEL[k]] = n;
  }
  const counts: Record<string, number> = {};
  for (const [key, label] of COUNT_LABELS) {
    const v = a.counts[key];
    if (v > 0) counts[label] = v;
  }
  const services: Record<string, number | string> = {};
  for (const s of selectedServices(a)) {
    const label = s.sku ? `${s.sku} ${s.name}` : `${s.name} (on assessment)`;
    services[label] = s.quantity ?? "On estimate";
  }

  const data: Record<string, unknown> = {};
  if (Object.keys(windows).length) data["Windows"] = windows;
  if (Object.keys(quick).length) data["Quick look"] = quick;
  if (Object.keys(notes).length) data["Notes"] = notes;
  if (Object.keys(counts).length) data["Window count"] = counts;
  if (Object.keys(services).length) data["Recommended services"] = services;
  data["Recommended plan"] = PLAN_LABEL[a.plan];
  data["Report"] = reportUrl;
  if (a.previousAssessmentId) data["Previous assessment"] = a.previousAssessmentId;
  return data;
}

/** The title on the Zolato card. */
export const zolatoTitle = (a: Assessment) => `Window Care Assessment, ${prettyDate(a.assessedOn)}`;

/**
 * Plain text for Zolato's estimate or customer notes, for when the sync fails
 * or the owner would rather paste than wait. SKUs and quantities only.
 */
export function copyForZolato(a: Assessment, reportUrl: string): string {
  const contact = [a.customer.phone, a.customer.email].filter(Boolean).join(", ");
  const lines = [
    `Window Care Assessment ${a.id}`,
    `Customer: ${[a.customer.name, contact].filter(Boolean).join(", ")}`,
    `Report: ${reportUrl}`,
  ];
  for (const s of selectedServices(a)) {
    lines.push(`${s.sku ?? s.name}, ${s.quantity ?? "on estimate"}`);
  }
  lines.push(`Plan: ${PLAN_LABEL[a.plan]}`);
  return lines.join("\n");
}

/* ------------------------------------------------------------- email ---- */

export interface EmailBody {
  subject: string;
  text: string;
  html: string;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The customer email. Short, plain, no images: the photos stay on the report
 * page, which keeps the message small and keeps it out of the clipping that
 * mail clients do to image-heavy mail.
 */
export function buildEmail(a: Assessment, reportUrl: string, subject: string): EmailBody {
  const hi = firstName(a.customer.name);
  const text = [
    `Hi ${hi}, thanks for having me out today.`,
    "",
    `Your Window Care Report is here: ${reportUrl}`,
    "",
    "It shows what I checked, photos of what I saw, and the services I recommend.",
    "Your price comes in a separate written estimate.",
    "",
    `Reply to this email or call ${PHONE_DISPLAY} with any questions.`,
    "",
    `${OWNER_NAME}, ${BUSINESS_NAME}`,
    WEBSITE_DISPLAY,
  ].join("\n");

  const html = `<!doctype html><html><body style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1b2630">
<p>Hi ${escapeHtml(hi)}, thanks for having me out today.</p>
<p>Your Window Care Report is here:<br><a href="${escapeHtml(reportUrl)}">${escapeHtml(reportUrl)}</a></p>
<p>It shows what I checked, photos of what I saw, and the services I recommend. Your price comes in a separate written estimate.</p>
<p>Reply to this email or call ${escapeHtml(PHONE_DISPLAY)} with any questions.</p>
<p>${escapeHtml(OWNER_NAME)}, ${escapeHtml(BUSINESS_NAME)}<br>${escapeHtml(WEBSITE_DISPLAY)}</p>
</body></html>`;

  return { subject, text, html };
}

/** Prefilled SMS, opened in the phone's own Messages app. No SMS provider. */
export function smsHref(a: Assessment, reportUrl: string): string {
  const body = `Hi ${firstName(a.customer.name)}, your Window Care Report from ${BUSINESS_NAME}: ${reportUrl}`;
  const number = a.customer.phone.replace(/[^\d+]/g, "");
  return `sms:${number}?&body=${encodeURIComponent(body)}`;
}
