/**
 * What leaves the tool: the report, the email, the clipboard text and the
 * Zolato payload.
 *
 * The rule the whole tool is built around is that none of them carries a
 * price. It is asserted here rather than trusted, because a price reaching the
 * customer ahead of the written estimate is the one failure that cannot be
 * taken back.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_AREAS, EMPTY_COUNTS, emptyScores, type Assessment } from "@/lib/wca/types";
import {
  buildEmail,
  buildReportView,
  buildZolatoData,
  copyForZolato,
  MONARCH_STANDARD,
  PRICE_LINE,
} from "@/lib/wca/view";
import { dataSize, ASSESSMENT_DATA_MAX } from "@/lib/wca/zolato";
import { assessmentIdFrom, baseAssessmentId, newReportToken, surnameSlug, TOKEN_RE } from "@/lib/wca/ids";
import { fakeAssessment, fakeBucket, fakeDb, fakeRow } from "./fakes";

const REPORT_URL = "https://www.monarchprowashidaho.com/r/tok_aaaaaaaaaaaaaaaaaaaaaaaa";

/** Every field filled, every area scored and noted, the full photo set. */
function maximal(): Assessment {
  const scores = emptyScores();
  for (const a of ALL_AREAS) {
    scores[a] = { rating: "needs_care", note: "Long note about this area. ".repeat(12) };
  }
  return fakeAssessment({
    counts: { ...EMPTY_COUNTS, standardIO: 48, standardExt: 12, large: 9, upper: 22, extraPanes: 30, skylights: 6 },
    scores,
    choices: {
      largeVariant: "io",
      xpaneVariant: "io",
      frontWalk: "3car",
      testSpotDone: true,
      hardWaterQty: 18,
      roofSqFt: 2800,
      rescreenQty: 4,
    },
    selected: [
      "win-io", "win-ext", "win-upper", "win-large", "win-xpane", "win-sky",
      "hard-water", "track-detail", "gutters", "house-wash", "roof-wash", "front-walk",
    ],
    photos: Array.from({ length: 24 }, (_, i) => ({
      id: `photo${i}`,
      area: ALL_AREAS[i % ALL_AREAS.length],
      caption: "A caption describing what the photo shows",
    })),
    previousAssessmentId: "WCA-20260512-PRINS",
    plan: "home_care",
  });
}

describe("no prices, anywhere", () => {
  const a = maximal();

  it("keeps the dollar sign out of the report", () => {
    expect(JSON.stringify(buildReportView(a))).not.toContain("$");
  });

  it("keeps it out of the email, text and HTML both", () => {
    const email = buildEmail(a, REPORT_URL, "Your Window Care Report from Monarch Pro Wash");
    expect(email.text).not.toContain("$");
    expect(email.html).not.toContain("$");
    expect(email.subject).not.toContain("$");
  });

  it("keeps it out of the clipboard text", () => {
    expect(copyForZolato(a, REPORT_URL)).not.toContain("$");
  });

  it("keeps it out of everything sent to Zolato", () => {
    expect(JSON.stringify(buildZolatoData(a, REPORT_URL))).not.toContain("$");
  });

  it("says where the price does come from, verbatim", () => {
    expect(PRICE_LINE).toBe(
      "Your price comes in a separate written estimate. Nothing is scheduled until you approve it.",
    );
    expect(buildReportView(a)).toBeDefined();
  });

  it("carries the Monarch Standard verbatim", () => {
    expect(MONARCH_STANDARD).toContain("full, thorough clean on the first visit");
    expect(MONARCH_STANDARD).toContain("No fine print and no runaround.");
  });
});

describe("the Zolato payload", () => {
  it("fits inside the 32 KB allowance with every field filled", () => {
    const data = buildZolatoData(maximal(), REPORT_URL);
    expect(dataSize(data)).toBeLessThan(ASSESSMENT_DATA_MAX);
  });

  it("stays one level deep, which is all Zolato renders", () => {
    const data = buildZolatoData(maximal(), REPORT_URL);
    for (const value of Object.values(data)) {
      if (typeof value !== "object" || value === null) continue;
      for (const inner of Object.values(value as Record<string, unknown>)) {
        expect(typeof inner).not.toBe("object");
      }
    }
  });

  it("leaves out empty notes and zero counts", () => {
    const a = fakeAssessment({ counts: { ...EMPTY_COUNTS, standardIO: 20, upper: 6 } });
    a.scores.glass = { rating: "watch", note: "" };
    const data = buildZolatoData(a, REPORT_URL);
    expect(data["Window count"]).toEqual({ "Standard, inside and out": 20, "Upper-story": 6 });
    expect(data["Notes"]).toBeUndefined();
  });

  it("carries the report link so the card is useful even without pdf_url", () => {
    expect(buildZolatoData(maximal(), REPORT_URL)["Report"]).toBe(REPORT_URL);
  });
});

describe("ids and tokens", () => {
  it("builds the id from the date and the surname", () => {
    expect(baseAssessmentId("2026-11-12", "Jane Prinsley")).toBe("WCA-20261112-PRINS");
    expect(surnameSlug("Jo Li")).toBe("LI");
    expect(surnameSlug("   ")).toBe("CUST");
  });

  it("suffixes a same-day collision rather than overwriting it", () => {
    const base = "WCA-20261112-PRINS";
    expect(assessmentIdFrom(base, new Set())).toBe(base);
    expect(assessmentIdFrom(base, new Set([base]))).toBe(`${base}-2`);
    expect(assessmentIdFrom(base, new Set([base, `${base}-2`]))).toBe(`${base}-3`);
  });

  it("mints report tokens with at least 128 bits of randomness", () => {
    const tokens = new Set(Array.from({ length: 200 }, () => newReportToken()));
    expect(tokens.size).toBe(200);
    for (const t of tokens) {
      expect(TOKEN_RE.test(t)).toBe(true);
      // base64url: 6 bits a character, so 22 characters is the 128-bit floor.
      expect(t.length).toBeGreaterThanOrEqual(32);
    }
  });
});

/* ------------------------------------------------------------------------ */

const env: Record<string, unknown> = {};
vi.mock("@/lib/wca/env", () => ({
  getEnv: async () => env,
  siteOrigin: () => "https://www.monarchprowashidaho.com",
}));

describe("consent reaches Zolato only when it was given", () => {
  beforeEach(() => vi.unstubAllGlobals());

  async function leadBodyFor(consentChecked: boolean) {
    const bodies: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        if (url.includes("/customers/lookup")) {
          return new Response(JSON.stringify({ error: { code: "not_found", message: "no" } }), { status: 404 });
        }
        if (url.includes("/leads")) {
          bodies.push(String(init.body));
          return new Response(JSON.stringify({ id: "cus_1", status: "created" }), { status: 201 });
        }
        return new Response(JSON.stringify({ id: "a_1", status: "created", customer_id: "cus_1" }), { status: 201 });
      }),
    );

    const { syncAssessment } = await import("@/lib/wca/sync");
    const record = fakeAssessment({
      consent: {
        checked: consentChecked,
        at: consentChecked ? "2026-11-12T19:00:00.000Z" : null,
        version: "2026-10-19",
        text: "EXACT CONSENT WORDING",
      },
    });
    await syncAssessment(fakeDb({}), "zk_test", record, fakeRow(), REPORT_URL, null);
    return JSON.parse(bodies[0]) as { consent?: { sms?: boolean; email?: boolean; text?: string } };
  }

  it("sends consent, with the exact wording, when the box was ticked", async () => {
    const body = await leadBodyFor(true);
    expect(body.consent).toBeDefined();
    expect(body.consent!.text).toBe("EXACT CONSENT WORDING");
    expect(body.consent!.sms).toBe(true);
    expect(body.consent!.email).toBe(true);
  });

  it("sends no consent fields at all when the box was not ticked", async () => {
    const body = await leadBodyFor(false);
    expect(body.consent).toBeUndefined();
  });
});

describe("a Zolato failure does not cost the customer their report", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    for (const k of Object.keys(env)) delete env[k];
  });

  it("still reports the send as successful when the sync fails", async () => {
    const record = fakeAssessment();
    Object.assign(env, {
      WCA_PIN: "123456",
      RESEND_API_KEY: "re_test",
      ZOLATO_API_KEY: "zk_test",
      WCA_REPLY_TO: "richard@example.com",
      DB: fakeDb({ "WCA-20261112-PRINS": fakeRow({ status: "draft" }) }),
      MEDIA: fakeBucket({ "wca/WCA-20261112-PRINS/assessment.json": record }),
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("api.resend.com")) {
          return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
        }
        // Everything Zolato is down.
        return new Response(JSON.stringify({ error: { code: "internal_error", message: "boom" } }), { status: 500 });
      }),
    );

    const { mintCookie, COOKIE_NAME } = await import("@/lib/wca/session");
    const mod = await import("@/pages/tools/wca/api/send");
    const res = await mod.POST({
      request: new Request("https://example.com/tools/wca/api/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `${COOKIE_NAME}=${await mintCookie("123456")}`,
        },
        body: JSON.stringify({ id: "WCA-20261112-PRINS" }),
      }),
      params: {},
      url: new URL("https://example.com/tools/wca/api/send"),
    } as never);

    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; emailId: string; sync: { ok: boolean; status: string } };
    expect(body.ok).toBe(true);
    expect(body.emailId).toBe("email_1");
    expect(body.sync.ok).toBe(false);
    expect(body.sync.status).toBe("failed");
  }, 20000);
});
