/**
 * Access control on the tool's routes.
 *
 * These are the tests that matter most: the API routes upload files and send
 * mail from the business domain, and the report routes hand out photographs of
 * a customer's house. Both have to be closed by default, and a wrong token has
 * to look exactly like a token that names nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAssessment, fakeBucket, fakeDb, fakeRow } from "./fakes";

const env: Record<string, unknown> = {};

vi.mock("@/lib/wca/env", () => ({
  getEnv: async () => env,
  siteOrigin: () => "https://www.monarchprowashidaho.com",
}));

const call = (handler: unknown, request: Request, params: Record<string, string> = {}) =>
  (handler as (ctx: { request: Request; params: Record<string, string>; url: URL }) => Promise<Response>)({
    request,
    params,
    url: new URL(request.url),
  });

beforeEach(() => {
  for (const k of Object.keys(env)) delete env[k];
  Object.assign(env, {
    WCA_PIN: "123456",
    DB: fakeDb({}),
    MEDIA: fakeBucket(),
    RESEND_API_KEY: "re_test",
    ZOLATO_API_KEY: "zk_test",
  });
});

describe("every /tools/wca API route refuses a request with no session", () => {
  const cases: [string, () => Promise<Record<string, unknown>>, "GET" | "POST"][] = [
    ["save", () => import("@/pages/tools/wca/api/save"), "POST"],
    ["load", () => import("@/pages/tools/wca/api/load"), "GET"],
    ["photo (upload)", () => import("@/pages/tools/wca/api/photo"), "POST"],
    ["photo (preview)", () => import("@/pages/tools/wca/api/photo"), "GET"],
    ["send (preview)", () => import("@/pages/tools/wca/api/send"), "GET"],
    ["send", () => import("@/pages/tools/wca/api/send"), "POST"],
    ["sync", () => import("@/pages/tools/wca/api/sync"), "POST"],
    ["estimate (list)", () => import("@/pages/tools/wca/api/estimate"), "GET"],
    ["estimate (link)", () => import("@/pages/tools/wca/api/estimate"), "POST"],
    ["link", () => import("@/pages/tools/wca/api/link"), "POST"],
    ["me", () => import("@/pages/tools/wca/api/me"), "GET"],
  ];

  for (const [name, load, method] of cases) {
    it(`${name} returns 401`, async () => {
      const mod = await load();
      const res = await call(
        mod[method],
        new Request("https://example.com/tools/wca/api/x", {
          method,
          ...(method === "POST" ? { body: "{}", headers: { "Content-Type": "application/json" } } : {}),
        }),
      );
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ error: "unauthorized" });
      expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    });
  }

  it("refuses rather than opens when WCA_PIN is not set at all", async () => {
    delete env.WCA_PIN;
    const mod = await import("@/pages/tools/wca/api/save");
    const res = await call(mod.POST, new Request("https://example.com/x", { method: "POST", body: "{}" }));
    expect(res.status).toBe(503);
  });
});

describe("a valid session is required to be forged, not guessed", () => {
  it("rejects a cookie that was not signed with the PIN", async () => {
    const { verifyCookie, mintCookie } = await import("@/lib/wca/session");
    const good = await mintCookie("123456");
    expect(await verifyCookie("123456", good)).toBe(true);
    expect(await verifyCookie("654321", good)).toBe(false);
  });

  it("rejects a cookie whose expiry has been pushed out by hand", async () => {
    const { verifyCookie, mintCookie } = await import("@/lib/wca/session");
    const good = await mintCookie("123456");
    const sig = good.slice(good.lastIndexOf(".") + 1);
    const forged = `${Date.now() + 10 * 24 * 3600 * 1000}.${sig}`;
    expect(await verifyCookie("123456", forged)).toBe(false);
  });

  it("rejects an expired cookie", async () => {
    const { verifyCookie, mintCookie } = await import("@/lib/wca/session");
    const old = await mintCookie("123456", Date.now() - 13 * 60 * 60 * 1000);
    expect(await verifyCookie("123456", old)).toBe(false);
  });
});

describe("report routes refuse a wrong or disabled token", () => {
  it("404s a photo for a token that names nothing", async () => {
    env.DB = fakeDb({});
    const mod = await import("@/pages/r/[token]/photos/[photo]");
    const res = await call(mod.GET, new Request("https://example.com/x"), {
      token: "tok_bbbbbbbbbbbbbbbbbbbbbbbb",
      photo: "aaaaaaaaaaaaaaaa.jpg",
    });
    expect(res.status).toBe(404);
  });

  it("404s a photo once the report link has been turned off", async () => {
    env.DB = fakeDb({ "tok_aaaaaaaaaaaaaaaaaaaaaaaa": fakeRow({ status: "link_off" }) });
    env.MEDIA = fakeBucket({ "wca/WCA-20261112-PRINS/photos/aaaaaaaaaaaaaaaa.jpg": "bytes" });
    const mod = await import("@/pages/r/[token]/photos/[photo]");
    const res = await call(mod.GET, new Request("https://example.com/x"), {
      token: "tok_aaaaaaaaaaaaaaaaaaaaaaaa",
      photo: "aaaaaaaaaaaaaaaa.jpg",
    });
    expect(res.status).toBe(404);
  });

  it("404s the PDF for a wrong token", async () => {
    env.DB = fakeDb({});
    const mod = await import("@/pages/r/[token]/report.pdf");
    const res = await call(mod.GET, new Request("https://example.com/x"), { token: "tok_cccccccccccccccccccccccc" });
    expect(res.status).toBe(404);
  });

  it("serves the photo for a live token, privately and unindexed", async () => {
    env.DB = fakeDb({ "tok_aaaaaaaaaaaaaaaaaaaaaaaa": fakeRow() });
    env.MEDIA = fakeBucket({ "wca/WCA-20261112-PRINS/photos/aaaaaaaaaaaaaaaa.jpg": "bytes" });
    const mod = await import("@/pages/r/[token]/photos/[photo]");
    const res = await call(mod.GET, new Request("https://example.com/x"), {
      token: "tok_aaaaaaaaaaaaaaaaaaaaaaaa",
      photo: "aaaaaaaaaaaaaaaa.jpg",
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("private");
    expect(res.headers.get("X-Robots-Tag")).toContain("noindex");
  });

  it("will not open a report from the assessment id alone", async () => {
    // The id is in Zolato notes and in the email subject line's neighbourhood,
    // so it must not be a key. Nothing routes on it, and it does not even match
    // the shape a token has to have.
    const { TOKEN_RE } = await import("@/lib/wca/ids");
    expect(TOKEN_RE.test("WCA-20261112-PRINS")).toBe(false);

    env.DB = fakeDb({ "tok_aaaaaaaaaaaaaaaaaaaaaaaa": fakeRow() });
    const mod = await import("@/pages/r/[token]/report.pdf");
    const res = await call(mod.GET, new Request("https://example.com/x"), { token: "WCA-20261112-PRINS" });
    expect(res.status).toBe(404);
  });
});

describe("send refuses what it should refuse", () => {
  const session = async () => {
    const { mintCookie, COOKIE_NAME } = await import("@/lib/wca/session");
    return { cookie: `${COOKIE_NAME}=${await mintCookie("123456")}` };
  };

  const sendRequest = async () =>
    new Request("https://example.com/tools/wca/api/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: (await session()).cookie },
      body: JSON.stringify({ id: "WCA-20261112-PRINS" }),
    });

  it("refuses when there is no email address", async () => {
    const record = fakeAssessment({ customer: { ...fakeAssessment().customer, email: "" } });
    env.DB = fakeDb({ "WCA-20261112-PRINS": fakeRow({ status: "draft" }) });
    env.MEDIA = fakeBucket({ "wca/WCA-20261112-PRINS/assessment.json": record });
    const mod = await import("@/pages/tools/wca/api/send");
    const res = await call(mod.POST, await sendRequest());
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: "no_email" });
  });

  it("refuses when the consent box was not ticked", async () => {
    const record = fakeAssessment({
      consent: { checked: false, at: null, version: "2026-10-19", text: "CONSENT" },
    });
    env.DB = fakeDb({ "WCA-20261112-PRINS": fakeRow({ status: "draft" }) });
    env.MEDIA = fakeBucket({ "wca/WCA-20261112-PRINS/assessment.json": record });
    const mod = await import("@/pages/tools/wca/api/send");
    const res = await call(mod.POST, await sendRequest());
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: "no_consent" });
  });
});
