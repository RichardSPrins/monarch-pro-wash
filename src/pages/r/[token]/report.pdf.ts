/**
 * The server-built PDF of a report.
 *
 * VERSION 2 ONLY. The file exists once Browser Rendering has produced it, and
 * until then this route is a 404 and the report page's own "Save as PDF"
 * button is the way to get one. That is a real difference worth stating: the
 * browser-printed file is made by the customer and is never stored, while this
 * one is stored and keeps working after the report link is turned off.
 *
 * Served inline so it opens in the browser's PDF viewer rather than dropping
 * into a downloads folder unseen, with the assessment id in the filename so a
 * saved copy is identifiable months later.
 */
import type { APIRoute } from "astro";
import * as db from "@/lib/wca/db";
import { getEnv } from "@/lib/wca/env";
import { TOKEN_RE } from "@/lib/wca/ids";
import { getPdf } from "@/lib/wca/storage";

export const prerender = false;

const NOT_FOUND = () =>
  new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } });

export const GET: APIRoute = async ({ params }) => {
  const token = params.token ?? "";
  if (!TOKEN_RE.test(token)) return NOT_FOUND();

  const env = await getEnv();
  if (!env.DB || !env.MEDIA) return NOT_FOUND();

  const row = await db.findByToken(env.DB, token);
  if (!row || row.status === "link_off") return NOT_FOUND();

  const obj = await getPdf(env.MEDIA, row.id);
  if (!obj) return NOT_FOUND();

  return new Response(obj.body as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Window-Care-Report-${row.id}.pdf"`,
      "Cache-Control": "private, max-age=3600",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
};
