/**
 * The recommendation engine: scores and counts in, services and a plan out.
 *
 * PURE ON PURPOSE. No fetch, no storage, no Date.now(), no randomness. The
 * whole of the tool's business judgement lives here so it can be unit tested
 * without a Worker, a database or a browser, and so the report, the email and
 * the Zolato payload all derive from one evaluation rather than three
 * reimplementations that drift.
 *
 * NO PRICES. Service names, SKUs and quantities only. Pricing is Zolato's job
 * and reaches the customer as a separate written estimate.
 */
import { offerRescreen } from "./config";
import {
  type AreaKey,
  type Choices,
  type Counts,
  type PlanKey,
  type Rating,
  type AreaScore,
  QUICK_AREAS,
  totalWindows,
} from "./types";

/** A quantity the owner has to type in, because no count on the form implies it. */
export const OWNER_ENTERED = null;

export interface Recommendation {
  /** Stable identity. Stored in `selected`, so renaming one drops a tick. */
  key: string;
  name: string;
  /** null when there is no SKU to send, which today means a 3-story house wash. */
  sku: string | null;
  /** Shown instead of a SKU when sku is null. */
  skuNote?: string;
  /** null means the owner types it. */
  quantity: number | null;
  /** Prefilled reason, editable by the owner before it reaches the report. */
  why: string;
  /** Only "Window cleaning, inside and out" starts ticked. */
  defaultChecked: boolean;
  /**
   * Set when the recommendation cannot be ticked yet, with the reason. Today
   * this is hard-water removal before a test spot has been done: quoting spot
   * removal without testing is how a job turns into an argument on site.
   */
  blockedBy?: string;
}

export interface Advisory {
  area: AreaKey;
  text: string;
}

export interface Evaluation {
  recommendations: Recommendation[];
  advisories: Advisory[];
  plan: PlanKey;
}

type Scores = Record<AreaKey, AreaScore>;

const flagged = (s: Scores, area: AreaKey): boolean =>
  s[area]?.rating === "watch" || s[area]?.rating === "needs_care";

const ratingWord = (r: Rating | null): string =>
  r === "needs_care" ? "needs care" : r === "watch" ? "worth watching" : "good";

/**
 * Prefilled "why" line. It names the area and what was seen, because a reason
 * the customer can check against their own house reads as real, and an
 * adjective reads as marketing. The owner can overwrite any of these.
 */
const whyFromScore = (s: Scores, area: AreaKey, label: string): string =>
  `From your scores: ${label} came back as ${ratingWord(s[area]?.rating ?? null)}.`;

/** Gutter cleaning is priced by storey, so the SKU follows the house. */
const gutterSku = (stories: number): string =>
  stories >= 3 ? "GUT-RES-3S" : stories === 2 ? "GUT-RES-2S" : "GUT-RES-1S";

export function evaluate(
  counts: Counts,
  scores: Scores,
  choices: Choices,
  stories: number,
): Evaluation {
  const recs: Recommendation[] = [];
  const advisories: Advisory[] = [];
  const total = totalWindows(counts);

  // Always offered, and the only one that starts ticked.
  recs.push({
    key: "win-io",
    name: "Window cleaning, inside and out",
    sku: "WIN-RES-IO",
    quantity: counts.standardIO,
    why: "Window cleaning inside and out, from the count taken on site.",
    defaultChecked: true,
  });

  if (counts.standardExt > 0) {
    recs.push({
      key: "win-ext",
      name: "Window cleaning, exterior only",
      sku: "WIN-RES-EXT",
      quantity: counts.standardExt,
      why: "Exterior-only cleaning for the windows that are not reachable inside.",
      defaultChecked: false,
    });
  }

  if (counts.upper > 0) {
    recs.push({
      key: "win-upper",
      name: "Upper-story surcharge",
      sku: "WIN-RES-UPPER",
      quantity: counts.upper,
      why: `${counts.upper} ${counts.upper === 1 ? "window sits" : "windows sit"} above the ground floor and need ladder work.`,
      defaultChecked: false,
    });
  }

  if (counts.large > 0) {
    recs.push({
      key: "win-large",
      name: "Large or picture window",
      sku: choices.largeVariant === "ext" ? "WIN-RES-LARGE-EXT" : "WIN-RES-LARGE-IO",
      quantity: counts.large,
      why: `${counts.large} large or picture ${counts.large === 1 ? "window" : "windows"}, which take longer than a standard opening.`,
      defaultChecked: false,
    });
  }

  if (counts.extraPanes > 0) {
    recs.push({
      key: "win-xpane",
      name: "Extra pane",
      sku: choices.xpaneVariant === "ext" ? "WIN-RES-XPANE-EXT" : "WIN-RES-XPANE-IO",
      quantity: counts.extraPanes,
      why: `${counts.extraPanes} extra ${counts.extraPanes === 1 ? "pane" : "panes"} beyond two per window.`,
      defaultChecked: false,
    });
  }

  if (counts.skylights > 0) {
    recs.push({
      key: "win-sky",
      name: "Skylight",
      sku: "WIN-RES-SKY",
      quantity: counts.skylights,
      why: `${counts.skylights} ${counts.skylights === 1 ? "skylight" : "skylights"} counted on site.`,
      defaultChecked: false,
    });
  }

  if (flagged(scores, "hardWater")) {
    recs.push({
      key: "hard-water",
      name: "Hard-water spot removal",
      sku: "WIN-RES-HW",
      quantity: choices.hardWaterQty,
      why: whyFromScore(scores, "hardWater", "hard-water spotting"),
      defaultChecked: false,
      // Spot removal is abrasive and does not always lift every deposit. The
      // test spot is what makes the recommendation honest, so it gates the tick.
      blockedBy: choices.testSpotDone ? undefined : "Test spot done",
    });
  }

  if (flagged(scores, "tracks")) {
    recs.push({
      key: "track-detail",
      name: "Track and sill detail",
      sku: "WIN-RES-TRACK",
      quantity: total,
      why: whyFromScore(scores, "tracks", "tracks and sills"),
      defaultChecked: false,
    });
  }

  if (flagged(scores, "gutters")) {
    recs.push({
      key: "gutters",
      name: "Gutter cleaning",
      sku: gutterSku(stories),
      quantity: 1,
      why: whyFromScore(scores, "gutters", "the gutters"),
      defaultChecked: false,
    });
  }

  if (flagged(scores, "siding")) {
    // Three-story house washes are quoted after a look rather than off a SKU.
    const threeUp = stories >= 3;
    recs.push({
      key: "house-wash",
      name: "House wash",
      sku: threeUp ? null : stories === 2 ? "HW-RES-2S" : "HW-RES-1S",
      skuNote: threeUp ? "On assessment" : undefined,
      quantity: 1,
      why: whyFromScore(scores, "siding", "the siding and trim"),
      defaultChecked: false,
    });
  }

  if (flagged(scores, "roof")) {
    recs.push({
      key: "roof-wash",
      name: "Roof soft wash",
      sku: "RW-ASPHALT",
      quantity: choices.roofSqFt,
      why: whyFromScore(scores, "roof", "the roof"),
      defaultChecked: false,
    });
  }

  if (flagged(scores, "driveway")) {
    recs.push({
      key: "front-walk",
      name: "Driveway and front walk",
      sku: choices.frontWalk === "3car" ? "FW-RES-3CAR" : "FW-RES-2CAR",
      quantity: 1,
      why: whyFromScore(scores, "driveway", "the driveway and walks"),
      defaultChecked: false,
    });
  }

  // Findings that are worth telling the customer and are not work Monarch sells.
  // Saying so plainly is the point: it is the difference between a report and a
  // sales sheet.
  if (flagged(scores, "seals")) {
    advisories.push({
      area: "seals",
      text: "Fogging between panes is a failed seal. Cleaning can't fix it. A glass shop can.",
    });
  }

  if (flagged(scores, "frames")) {
    advisories.push({ area: "frames", text: "Noted for you. Not part of a cleaning." });
  }

  if (scores.screens?.rating === "needs_care") {
    advisories.push({ area: "screens", text: "Noted for you." });
    if (offerRescreen) {
      recs.push({
        key: "rescreen",
        name: "Rescreen",
        sku: "SCRN-REPAIR",
        quantity: choices.rescreenQty,
        why: whyFromScore(scores, "screens", "the screens"),
        defaultChecked: false,
      });
    }
  }

  return { recommendations: recs, advisories, plan: recommendPlan(scores) };
}

/**
 * Plan suggestion. Anything flagged outside the windows means the house as a
 * whole wants a visit schedule, not a window schedule.
 */
export function recommendPlan(scores: Scores): PlanKey {
  return QUICK_AREAS.some((a) => flagged(scores, a)) ? "home_care" : "window_2";
}

/** The one line that sits under every plan. */
export const PLAN_NOTE = "I re-score your home at every visit so you can see what changed.";
