/**
 * The shape of an assessment. This is the contract between the tool page, the
 * R2 record, the report view and the Zolato payload, so it is kept in one
 * place and everything imports from here.
 */

export type Rating = "good" | "watch" | "needs_care";

/** Window areas, in the order they appear on the form and in the report. */
export const WINDOW_AREAS = [
  "glass",
  "hardWater",
  "screens",
  "tracks",
  "seals",
  "frames",
] as const;

/** Quick-look areas, same ordering rule. */
export const QUICK_AREAS = ["gutters", "siding", "roof", "driveway"] as const;

export const ALL_AREAS = [...WINDOW_AREAS, ...QUICK_AREAS] as const;

export type WindowArea = (typeof WINDOW_AREAS)[number];
export type QuickArea = (typeof QUICK_AREAS)[number];
export type AreaKey = (typeof ALL_AREAS)[number];

/** Display names. Used on the form, in the report and in the Zolato payload,
 *  so a rename here renames all three and keeps them consistent. */
export const AREA_LABEL: Record<AreaKey, string> = {
  glass: "Glass",
  hardWater: "Hard-water spots",
  screens: "Screens",
  tracks: "Tracks and sills",
  seals: "Seals",
  frames: "Frames and caulk",
  gutters: "Gutters",
  siding: "Siding and trim",
  roof: "Roof",
  driveway: "Driveway and walks",
};

export const RATING_LABEL: Record<Rating, string> = {
  good: "Good",
  watch: "Watch",
  needs_care: "Needs care",
};

export type Stories = 1 | 2 | 3;

export interface Customer {
  name: string;
  email: string;
  phone: string;
  address: string;
  stories: Stories;
}

/** Window counts. Panes and skylights are not windows, so they are excluded
 *  from totalWindows() below. Upper-story windows ARE windows and are counted. */
export interface Counts {
  standardIO: number;
  standardExt: number;
  large: number;
  upper: number;
  extraPanes: number;
  skylights: number;
}

export const EMPTY_COUNTS: Counts = {
  standardIO: 0,
  standardExt: 0,
  large: 0,
  upper: 0,
  extraPanes: 0,
  skylights: 0,
};

/**
 * Total window count, used as the default quantity for whole-house services.
 * Extra panes are a surcharge on a window already counted, and skylights are
 * not windows, so neither is added.
 */
export function totalWindows(c: Counts): number {
  return c.standardIO + c.standardExt + c.large + c.upper;
}

export interface AreaScore {
  rating: Rating | null;
  note: string;
}

export interface Photo {
  id: string;
  area: AreaKey;
  caption: string;
}

/** Owner choices that a score cannot decide. */
export interface Choices {
  /** Large or picture windows: inside and out, or exterior only. */
  largeVariant: "io" | "ext";
  /** Extra panes: inside and out, or exterior only. */
  xpaneVariant: "io" | "ext";
  /** Driveway and front walk: two-car or three-car. */
  frontWalk: "2car" | "3car";
  /** Set once a hard-water test spot has actually been done on site. */
  testSpotDone: boolean;
  /** Quantities the owner types in rather than reads off a count. */
  hardWaterQty: number | null;
  roofSqFt: number | null;
  rescreenQty: number | null;
}

export const EMPTY_CHOICES: Choices = {
  largeVariant: "io",
  xpaneVariant: "io",
  frontWalk: "2car",
  testSpotDone: false,
  hardWaterQty: null,
  roofSqFt: null,
  rescreenQty: null,
};

export type PlanKey = "home_care" | "window_2" | "window_4" | "window_12" | "none";

export const PLAN_LABEL: Record<PlanKey, string> = {
  home_care: "Home Care plan: house wash, exterior windows and gutters, spring and fall",
  window_2: "Window plan, twice a year",
  window_4: "Window plan, four visits a year",
  window_12: "Window plan, monthly",
  none: "No plan",
};

/** A service the owner has ticked, with the quantity and reason as sent. */
export interface SelectedService {
  key: string;
  name: string;
  sku: string | null;
  quantity: number | null;
  why: string;
}

export interface ChangeLogEntry {
  at: string;
  note: string;
}

export type AssessmentStatus = "draft" | "sent" | "link_off";

export interface Assessment {
  /** Record format, so a later shape change can migrate rather than guess. */
  version: 1;
  id: string;
  status: AssessmentStatus;
  customer: Customer;
  assessedOn: string;
  consent: {
    checked: boolean;
    at: string | null;
    version: string;
    text: string;
  };
  counts: Counts;
  scores: Record<AreaKey, AreaScore>;
  photos: Photo[];
  choices: Choices;
  /** Keys of the recommendations the owner ticked. */
  selected: string[];
  /** Owner edits to the prefilled "why" lines, keyed by recommendation key. */
  whyOverrides: Record<string, string>;
  plan: PlanKey;
  previousAssessmentId: string | null;
  /** Ratings from the previous assessment, for the "Watch to Good" column. */
  previousScores: Partial<Record<AreaKey, Rating>> | null;
  changeLog: ChangeLogEntry[];
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function emptyScores(): Record<AreaKey, AreaScore> {
  const out = {} as Record<AreaKey, AreaScore>;
  for (const a of ALL_AREAS) out[a] = { rating: null, note: "" };
  return out;
}
