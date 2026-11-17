/**
 * The Zolato client, against a mocked API.
 *
 * The retry matrix is the part worth pinning down: retrying a 422 would file
 * the same bad payload three times and still fail, and NOT retrying a 429
 * would lose an assessment to a momentary rate limit.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachEstimatePhotos,
  chunkPhotos,
  createLead,
  lookupCustomer,
  upsertAssessment,
  ZolatoError,
} from "@/lib/wca/zolato";

const KEY = "zk_test";

function mockFetch(responses: { status: number; body: unknown; headers?: Record<string, string> }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const next = responses.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(next.body), {
      status: next.status,
      headers: next.headers,
    });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("customer lookup", () => {
  it("returns the customer and their estimates when one matches", async () => {
    mockFetch([
      {
        status: 200,
        body: {
          customer: { id: "cus_1", name: "Jane Prinsley" },
          matched_by: "email",
          estimates: [{ id: "est_1", number: "1042", status: "open" }],
        },
      },
    ]);
    const res = await lookupCustomer(KEY, { email: "jane@example.com" });
    expect(res.customer.id).toBe("cus_1");
    expect(res.estimates).toHaveLength(1);
  });

  it("hands a 409 back with its candidates rather than guessing", async () => {
    mockFetch([
      {
        status: 409,
        body: {
          error: { code: "ambiguous", message: "More than one customer matches." },
          customers: [
            { id: "cus_1", name: "Jane Prinsley" },
            { id: "cus_2", name: "J Prinsley" },
          ],
        },
      },
    ]);
    const err = await lookupCustomer(KEY, { phone: "2085550100" }).catch((e) => e);
    expect(err).toBeInstanceOf(ZolatoError);
    expect(err.code).toBe("ambiguous");
    expect((err.body as { customers: unknown[] }).customers).toHaveLength(2);
  });

  it("refuses to send two identifiers at once", async () => {
    mockFetch([]);
    expect(() => lookupCustomer(KEY, { email: "a@b.c", phone: "2085550100" })).toThrow(ZolatoError);
  });
});

describe("lead creation", () => {
  it("creates the customer when lookup found nobody", async () => {
    const calls = mockFetch([{ status: 201, body: { id: "cus_9", status: "created" } }]);
    const res = await createLead(KEY, {
      name: "Jane Prinsley",
      email: "jane@example.com",
      source: "Window Care Assessment",
      brand: "Monarch Pro Wash",
      external_id: "WCA-20261112-PRINS",
    });
    expect(res.id).toBe("cus_9");
    const sent = JSON.parse(String(calls[0].init.body));
    expect(sent.brand).toBe("Monarch Pro Wash");
    expect(sent.external_id).toBe("WCA-20261112-PRINS");
  });

  it("keeps the lead body inside the 16 KB request limit", async () => {
    const calls = mockFetch([{ status: 201, body: { id: "cus_9", status: "created" } }]);
    await createLead(KEY, { name: "Jane Prinsley", message: "x".repeat(20000) });
    expect(new TextEncoder().encode(String(calls[0].init.body)).length).toBeLessThan(16 * 1024);
  });
});

describe("the retry matrix", () => {
  it("does not retry a 422, because the payload will not fix itself", async () => {
    const calls = mockFetch([
      { status: 422, body: { error: { code: "validation_failed", message: "bad", fields: { title: "is required" } } } },
    ]);
    const err = await upsertAssessment(KEY, { external_id: "x", title: "" }).catch((e) => e);
    expect(err.status).toBe(422);
    expect(calls).toHaveLength(1);
  });

  it("does not retry a 401", async () => {
    const calls = mockFetch([{ status: 401, body: { error: { code: "unauthorized", message: "no" } } }]);
    await upsertAssessment(KEY, { external_id: "x", title: "t" }).catch(() => {});
    expect(calls).toHaveLength(1);
  });

  it("retries a 429 after the Retry-After it was given", async () => {
    const calls = mockFetch([
      { status: 429, body: { error: { code: "rate_limited", message: "slow down" } }, headers: { "retry-after": "1" } },
      { status: 201, body: { id: "a_1", status: "created", customer_id: "cus_1" } },
    ]);
    const started = Date.now();
    const res = await upsertAssessment(KEY, { external_id: "x", title: "t" });
    expect(res.status).toBe("created");
    expect(calls).toHaveLength(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(900);
  });

  it("gives up after three attempts on a 503", async () => {
    const calls = mockFetch([
      { status: 503, body: { error: { code: "unavailable", message: "later" } }, headers: { "retry-after": "0" } },
      { status: 503, body: { error: { code: "unavailable", message: "later" } }, headers: { "retry-after": "0" } },
      { status: 503, body: { error: { code: "unavailable", message: "later" } }, headers: { "retry-after": "0" } },
    ]);
    await upsertAssessment(KEY, { external_id: "x", title: "t" }).catch(() => {});
    expect(calls).toHaveLength(3);
  });
});

describe("assessment card", () => {
  it("drops pdf_url and retries once when Zolato rejects the link", async () => {
    const calls = mockFetch([
      { status: 422, body: { error: { code: "validation_failed", message: "bad", fields: { pdf_url: "must be a PDF" } } } },
      { status: 201, body: { id: "a_1", status: "created", customer_id: "cus_1" } },
    ]);
    const res = await upsertAssessment(KEY, {
      external_id: "x",
      title: "t",
      pdf_url: "https://example.com/r/tok/report",
    });
    expect(res.status).toBe("created");
    expect(JSON.parse(String(calls[0].init.body)).pdf_url).toBeDefined();
    expect(JSON.parse(String(calls[1].init.body)).pdf_url).toBeUndefined();
  });
});

describe("estimate photos", () => {
  it("reports attached and failed counts without throwing on a bad photo", async () => {
    mockFetch([
      {
        status: 200,
        body: {
          estimate_id: "est_1",
          estimate_number: "1042",
          photos: { attached: 1, failed: [{ url: "https://x/2.jpg", reason: "download timed out" }] },
        },
      },
    ]);
    const res = await attachEstimatePhotos(KEY, { estimate_number: "1042" }, ["https://x/1.jpg", "https://x/2.jpg"]);
    expect(res.photos.attached).toBe(1);
    expect(res.photos.failed[0].reason).toContain("timed out");
  });

  it("explains a closed estimate in plain words", async () => {
    mockFetch([{ status: 409, body: { error: { code: "estimate_closed", message: "closed" } } }]);
    const err = await attachEstimatePhotos(KEY, { estimate_number: "1042" }, ["https://x/1.jpg"]).catch((e) => e);
    expect(err.plain).toBe("That estimate has already been accepted, so photos cannot be added to it.");
  });

  it("splits more than ten photos into separate calls", () => {
    expect(chunkPhotos(Array.from({ length: 23 }, (_, i) => i)).map((b) => b.length)).toEqual([10, 10, 3]);
  });
});
