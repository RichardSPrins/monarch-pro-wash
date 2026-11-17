/**
 * The recommendation engine. These are the rules Richard reads off on site, so
 * they are tested as rules rather than through the UI.
 */
import { describe, expect, it } from "vitest";
import { evaluate, recommendPlan } from "@/lib/wca/recommend";
import { offerRescreen } from "@/lib/wca/config";
import {
  EMPTY_CHOICES,
  EMPTY_COUNTS,
  emptyScores,
  totalWindows,
  type AreaKey,
  type Choices,
  type Counts,
  type Rating,
} from "@/lib/wca/types";

const scoresWith = (overrides: Partial<Record<AreaKey, Rating>>) => {
  const s = emptyScores();
  for (const [k, v] of Object.entries(overrides)) s[k as AreaKey].rating = v;
  return s;
};

const run = (
  opts: {
    counts?: Partial<Counts>;
    scores?: Partial<Record<AreaKey, Rating>>;
    choices?: Partial<Choices>;
    stories?: number;
  } = {},
) =>
  evaluate(
    { ...EMPTY_COUNTS, ...opts.counts },
    scoresWith(opts.scores ?? {}),
    { ...EMPTY_CHOICES, ...opts.choices },
    opts.stories ?? 1,
  );

const byKey = (res: ReturnType<typeof run>, key: string) =>
  res.recommendations.find((r) => r.key === key);

describe("hard-water spot removal", () => {
  it("is added at Needs care and cannot be ticked until a test spot is done", () => {
    const res = run({ scores: { hardWater: "needs_care" } });
    const rec = byKey(res, "hard-water");
    expect(rec).toBeDefined();
    expect(rec!.sku).toBe("WIN-RES-HW");
    expect(rec!.blockedBy).toBe("Test spot done");
  });

  it("unblocks once the test spot is recorded", () => {
    const res = run({ scores: { hardWater: "needs_care" }, choices: { testSpotDone: true } });
    expect(byKey(res, "hard-water")!.blockedBy).toBeUndefined();
  });

  it("is not offered when the glass is good", () => {
    expect(byKey(run({ scores: { hardWater: "good" } }), "hard-water")).toBeUndefined();
  });
});

describe("track and sill detail", () => {
  it("is added at Watch with the total window count as the quantity", () => {
    const counts = { standardIO: 20, upper: 6 };
    const res = run({ counts, scores: { tracks: "watch" } });
    const rec = byKey(res, "track-detail");
    expect(rec).toBeDefined();
    expect(rec!.sku).toBe("WIN-RES-TRACK");
    expect(rec!.quantity).toBe(26);
    expect(rec!.quantity).toBe(totalWindows({ ...EMPTY_COUNTS, ...counts }));
  });

  it("does not count extra panes or skylights as windows", () => {
    const res = run({
      counts: { standardIO: 10, extraPanes: 4, skylights: 2 },
      scores: { tracks: "watch" },
    });
    expect(byKey(res, "track-detail")!.quantity).toBe(10);
  });
});

describe("plan", () => {
  it("recommends Home Care when any quick-look area is Watch", () => {
    expect(recommendPlan(scoresWith({ gutters: "watch" }))).toBe("home_care");
    expect(run({ scores: { roof: "watch" } }).plan).toBe("home_care");
  });

  it("recommends the twice-a-year window plan when every quick-look area is Good", () => {
    const allGood = { gutters: "good", siding: "good", roof: "good", driveway: "good" } as const;
    expect(recommendPlan(scoresWith(allGood))).toBe("window_2");
  });
});

describe("findings that are not work", () => {
  it("adds the glass-shop note for failed seals and sells nothing", () => {
    const res = run({ scores: { seals: "needs_care" } });
    expect(res.advisories.map((a) => a.area)).toContain("seals");
    expect(res.advisories.find((a) => a.area === "seals")!.text).toContain("glass shop");
    expect(res.recommendations.some((r) => r.key.includes("seal"))).toBe(false);
  });

  it("adds no service for screens while rescreening is parked", () => {
    expect(offerRescreen).toBe(false);
    const res = run({ scores: { screens: "needs_care" } });
    expect(byKey(res, "rescreen")).toBeUndefined();
    expect(res.advisories.find((a) => a.area === "screens")!.text).toBe("Noted for you.");
  });
});

describe("storey-dependent SKUs", () => {
  it("picks the gutter SKU from the number of stories", () => {
    expect(byKey(run({ scores: { gutters: "watch" }, stories: 1 }), "gutters")!.sku).toBe("GUT-RES-1S");
    expect(byKey(run({ scores: { gutters: "watch" }, stories: 2 }), "gutters")!.sku).toBe("GUT-RES-2S");
    expect(byKey(run({ scores: { gutters: "watch" }, stories: 3 }), "gutters")!.sku).toBe("GUT-RES-3S");
  });

  it("has no house-wash SKU for a three-story house and says so", () => {
    const rec = byKey(run({ scores: { siding: "watch" }, stories: 3 }), "house-wash")!;
    expect(rec.sku).toBeNull();
    expect(rec.skuNote).toBe("On assessment");
  });
});

describe("the always-on service", () => {
  it("offers window cleaning inside and out, ticked, with nothing else ticked", () => {
    const res = run({ counts: { standardIO: 12 }, scores: { gutters: "watch" } });
    const io = byKey(res, "win-io")!;
    expect(io.sku).toBe("WIN-RES-IO");
    expect(io.quantity).toBe(12);
    expect(io.defaultChecked).toBe(true);
    expect(res.recommendations.filter((r) => r.defaultChecked)).toHaveLength(1);
  });
});
