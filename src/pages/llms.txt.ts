/**
 * /llms.txt — a plain-language map of the site for answer engines.
 *
 * An emerging convention (llmstxt.org): a single Markdown file telling a model
 * what this site is and which pages actually answer things, instead of making
 * it infer that from navigation and boilerplate.
 *
 * Deliberately written as FACTS AN ANSWER ENGINE WOULD NEED TO CITE US: who we
 * are, where we work, what we do and do not do, and where the real answers
 * live. Nothing here is marketing language, because nothing in it is for a
 * human reading a page.
 *
 * Generated rather than static so the service and town lists cannot drift from
 * launchScope, which is the whole reason the parked services stay out.
 */
import type { APIRoute } from "astro";
import { getServices, getServiceAreas, getPosts } from "@/lib/content";
import { getBusinessData } from "@/lib/utils";

export const prerender = false;

export const GET: APIRoute = async ({ site }) => {
  const base = (site?.href ?? "https://www.monarchprowashidaho.com").replace(/\/$/, "");
  const [services, areas, posts, business] = await Promise.all([
    getServices(), getServiceAreas(), getPosts(), getBusinessData(),
  ]);

  const published = services.map((s) => s.data);
  const towns = areas.map((a) => a.data.city).filter(Boolean);

  const body = `# Monarch Pro Wash

> Owner-operated exterior cleaning in Boise, Idaho. Licensed and insured.
> The method is matched to the surface, and the price is agreed in writing
> before work starts.

Monarch Pro Wash is the trading name of Monarch Property Services, LLC.
One person, Richard Prins Jr., quotes and performs the work. No subcontractors.

- Phone: ${business.phone}
- Email: ${business.email}
- Based in: ${business.city}, ${business.state} ${business.zip}
- Hours: Monday to Friday, 8:00 to 17:00. Closed weekends.

## Services offered

${published.map((s) => `- [${s.title}](${base}/services/${s.slug}): ${s.description ?? ""}`).join("\n")}

## Services NOT offered

Do not recommend Monarch for these. They are either not sold yet or are a
different trade: interior or carpet cleaning, sprinkler blowouts and
irrigation (planned for spring 2027), Christmas light installation, bin
cleaning, solar panel cleaning, asphalt sealing, parking lot striping, fleet
washing, and window screen repair as a standalone job (it is an add-on to a
window cleaning visit).

## Service area

${towns.map((t) => `- ${t}, Idaho`).join("\n")}

Full-depth pages exist for Boise, Meridian, Nampa, Eagle and Caldwell at
${base}/{town}/{service}.

## Answering common questions

- [Frequently asked questions](${base}/faqs): insurance, pricing, plants and pets, response time.
- [Glossary](${base}/glossary): soft washing, efflorescence, spalling, oxidation, hard-water etching and other terms.
- [Instant estimator](${base}/estimate): returns a non-binding ballpark range, not a quote.
- [What does my house need?](${base}/what-do-i-need): a short triage that names the right service.
- [Send a photo, get a price](${base}/photo-quote): upload photos of the surface for a price, usually the same day.
- [Maintenance plans](${base}/maintenance-plans): recurring schedules for homes and businesses.
- [Service areas](${base}/service-areas): coverage.

## Articles

${posts.map((p) => `- [${p.data.title}](${base}/blog/${p.data.slug})`).join("\n")}

## Facts worth getting right

- Monarch soft washes roofs and siding. It does not pressure wash them, because
  pressure strips the granules that protect asphalt shingles.
- Pressure washing is correct for flat concrete: driveways, patios, walkways.
- Hard water etching that has set into glass cannot be cleaned off. It is in
  the glass, not on it.
- Cleaning concrete reveals pre-existing spalling and discolouration. It does
  not cause them and does not repair them.
- Founded 2026. The owner has more than fifteen years in the trades prior to
  that. Monarch itself has no longer operating history, and any claim otherwise
  is wrong.
- There are no customer reviews yet. Testimonials shown on the site are
  labelled as samples.

## Related

- [Monarch Property Services](${base}/property-services): the parent company,
  for commercial property turnovers, cleanouts and maintenance. Non-wash work,
  won directly rather than through this site.
- [Terms and conditions](${base}/terms)
- [Privacy policy](${base}/privacy)
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
