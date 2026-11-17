/**
 * The "Zolato connection" line in the tool.
 *
 * Confirms the key works and names the brand these assessments file under, so
 * a revoked key or a missing source shows up before a customer is standing
 * there waiting rather than after.
 */
import type { APIRoute } from "astro";
import { ZOLATO_BRAND, ZOLATO_SOURCE } from "@/lib/wca/config";
import { isResponse, json, requireSession } from "@/lib/wca/guard";
import { me, ZolatoError } from "@/lib/wca/zolato";

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const guard = await requireSession(request);
  if (isResponse(guard)) return guard;
  const { env } = guard;
  if (!env.ZOLATO_API_KEY) return json({ ok: false, error: "zolato_not_configured" }, 503);

  try {
    const info = await me(env.ZOLATO_API_KEY);
    const brand = info.brands.find((b) => b.name.toLowerCase() === ZOLATO_BRAND.toLowerCase());
    return json({
      ok: true,
      company: info.company,
      brand: brand?.name ?? null,
      // Zolato falls back to the key's default source when the name we send is
      // not in the business's source list, silently. Surfacing both lets the
      // owner see that the fallback is what is happening.
      source: ZOLATO_SOURCE,
      defaultSource: info.default_source,
    });
  } catch (err) {
    const message = err instanceof ZolatoError ? err.plain : "Could not reach Zolato.";
    return json({ ok: false, error: message }, 502);
  }
};
