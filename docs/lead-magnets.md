# Lead Magnets & Lead Capture

Strategy + architecture for free, value-first tools that convert visitors into
segmented, followed-up leads. Built as a **platform**: the plumbing is built once
so each new magnet and each placement becomes **CMS config, not a code project.**

Guiding principle (think like a marketing engineer): **immense value up front,
minimal effort on our end, a better-quality lead list.** The tool does the
qualifying; the CRM does the follow-up; the owner only works the hot queue.

---

## The three layers

**1) Magnet library** — the tools. Each computes real value client-side (instant,
cheap) and gates the *result* behind an opt-in.

**2) Placement engine (CMS-controlled)** — how a magnet appears:
- **Inline block** — a `magnet:*` section variant in the registry, droppable in any
  JSON-composed page: `{ "type": "magnet:cta", "data": { "magnet": "seasonal-calendar", … } }`.
- **CTA banner** — a compact opt-in you attach in blog posts / landing pages. ← *shipped first*
- **Pop-ins** *(planned)* — a `placements` collection mapping **trigger → magnet →
  where** (exit-intent on `/services/*`, 60%-scroll on a blog post, timed on town
  pages), with page-match rules + frequency cap + on/off, all from the CMS.

**3) Capture & routing** — one endpoint (`/api/lead`), one tag contract, and a
branch: **convert-now vs. drop-to-nurture.**

---

## Magnet catalog

**Tier 0 — ungated (SEO + trust, soft capture)**
- "What should this cost in the Treasure Valley?" cost-range guides per service.
- Printable TV exterior-care calendar (teaser → opt-in for the PDF).

**Tier 1 — low-friction opt-in (email/phone → a result; cold→warm)**
- **Seasonal Home Exterior Maintenance Calendar** — TV-specific freeze-thaw timeline.
  The nurture engine: seeds seasonal tags we campaign against all year.
- **HOA Notice Response Kit** — for people who got a letter (big in Meridian/Eagle).
- Hard-water spot guide / solar output one-pager / new-build punch list.

**Tier 2 — interactive, result gated behind opt-in (core magnets; warm→hot)**
- **Instant Price Estimator** ⭐ — service(s) + stories/size + surfaces + town → range.
  Reuses service+town slugs and the existing quiz UI.
- **"Is it algae or just dirt?" roof check** → `roof-cleaning`.
- **Solar output-loss calculator** → `solar-panel-cleaning` (Nampa farmland, Eagle foothills).
- **Gutter risk score** → `gutter-cleaning`.
- **Bin-cleaning savings/freshness calc** → recurring revenue.
- **"Which service do I need?" triage** — standalone version of the SIA quiz.

**Tier 3 — high-intent (hot)**
- **Instant quote → pick a time** (estimator + booking).
- **Sprinkler-blowout / Christmas-light early-bird lists** — seasonal list-building.

---

## Convert-now vs. nurture

Rule: **if the tool reveals urgency + a clear next step + a price they'll accept,
offer the booking right there.** Everyone else is captured pre-scoped and dropped
into a nurture sequence.

| Magnet | Immediate conversion (hot) | Otherwise → nurture |
|---|---|---|
| Price Estimator | "Lock this price + grab a slot" / "Text me the exact quote today" / add-a-service bundle | drip the saved estimate + seasonal urgency + reviews |
| Roof "is it algae?" | high likelihood → book soft-wash | roof-algae education drip |
| Solar output-loss | "$X/yr lost → book / 2×-year plan" | solar-savings drip |
| Gutter risk score | high risk → "book before first freeze" | fall reminder list |
| Bin-cleaning calc | "start recurring" (subscription) | one-time offer drip |
| HOA notice kit | fast-track quote | HOA-standards drip |
| Which-service triage | routes into the matching estimator | — |
| Seasonal calendar / early-bird | — | subscriber → timed seasonal campaigns |

**Estimator conversion (three exits after the range):** (a) book a slot now,
(b) "confirm exact price, text me today" (hot handoff), (c) add a second service
→ bundle discount (raises ticket size + reveals multi-service intent). Non-bookers
still leave service + area + property + timeline + a $ band.

---

## Capture contract (`/api/lead`)

One CRM-agnostic endpoint. Every magnet POSTs JSON; the route normalizes to:

```jsonc
{
  "receivedAt": "ISO-8601",
  "source": "magnet:<slug>",
  "magnet": "<slug>",
  "tags": ["src:…", "svc:…", "area:…", "prop:…", "interest:…", "temp:…"],
  "contact": { "name?", "email?", "phone?", "address?", "city?" },
  "page": "/where/it/was/submitted",
  "answers": { /* everything else the tool collected */ }
}
```

### Tag taxonomy (namespaced; mirrors the site's own slugs)
- `src:` — magnet source: `src:seasonal-calendar`, `src:price-estimator`, …
- `svc:` — service interest — **reuse the 18 service slugs** (`svc:roof-cleaning`, …).
- `area:` — **reuse the town slugs** (`area:eagle`, `area:garden-city`, …).
- `prop:` — `prop:residential | commercial | hoa | manufactured`.
- `interest:` — recurring/seasonal programs: `interest:sprinkler-blowout`,
  `interest:christmas-lights`, `interest:recurring-bin`, `interest:maintenance-plan`.
- `stage:` — lifecycle: `stage:subscriber | lead | mql | quote-requested | customer | recurring`.
- `temp:` — `temp:cold | warm | hot` (or a numeric lead-score field).
- `consent:` — `consent:email | consent:sms`.

**Tags vs. custom fields:** tags = segmentation/automation triggers (low-cardinality,
enumerable). Per-contact *values* (address, sqft/stories, surfaces, est_min/est_max,
timeline, last_service_date, quiz_json, lead_score) go in **custom fields**.

### Lifecycle
`Subscriber → Lead → MQL/Engaged → Quote Requested (→ Opportunity) → Customer →
Recurring/Reactivation`. Each tool **upserts the same contact** (by email/phone),
accumulates tags, raises the score, and advances the stage.

---

## CRM — Zolato, WIRED ✅

`deliverLead()` in `src/pages/api/lead.ts` posts every lead to the Zolato public
API: `POST https://zolato.ai/api/public/v1/leads`, `Authorization: Bearer <key>`.
Autopilot was removed; this replaced it.

**Accepted top-level fields** (established by probing the endpoint's own
validation errors — anything else is rejected with a 422 naming the field):
`name, phone, email, address, service, message, source, consent, custom_fields`.
All of our routing detail therefore goes into `custom_fields` under
human-readable labels, because Zolato prints those keys verbatim on the lead.

**`source`** is the label shown on the lead in the CRM. It used to be the literal
string `"Website"` for everything, which is true of every lead here and so told
you nothing. `zolatoSource()` now maps the internal token:

| internal | shown in Zolato |
|---|---|
| `magnet:<slug>` | `Lead Magnet: <Slug>` |
| `magnet:price-estimator` | `Instant Estimator` |
| `reminder:<slug>` | `Seasonal Reminder: <Slug>` |
| `contact` | `Contact Form` |
| `quote` | `Quote Request` |
| `form` | `Website Form` |
| anything else | titleized as-is |

**Consent.** Zolato requires `consent.text` — "the exact wording the person
agreed to" — whenever sms or email consent is asserted. Every form renders the
disclosure from `src/content/copy/consent.ts` next to its submit control, and the
adapter transmits that same constant. Neither side keeps its own copy, so the
record cannot drift from what was displayed. **Never assert consent from a form
that does not show it.**

**Zolato merges leads by contact.** Three probes with different `source` values
came back as one id with `status: "merged"`. So the same person filling two forms
is one lead with both histories, not two records.

**Failure is surfaced, not swallowed.** `/api/lead` used to answer `{"ok":true}`
while every adapter failed, silently losing leads. It now returns **502** when
nothing accepted the lead. A `201` carrying `status: "needs_review"` counts as a
failure too, because it means Zolato could not identify a lead from the payload.
A magnet still hands over its file on a 502 — the visitor kept their side of the
exchange.

**Limits:** 60 requests/minute, 1,000/day.

**Secret:** `ZOLATO_API_KEY`, declared in the `astro:env` server schema. Treat it
like a password. `.dev.vars` for dev; **`npx wrangler secret put ZOLATO_API_KEY`**
for production — never in `wrangler.jsonc` `vars`, which is committed to git.

> Chatbot / future channels: post the normalized shape to `/api/lead` with a
> `source` of your choosing — it flows through the same adapter, no new CRM code.

---

## Current status (what's built)

- **`/api/lead`** — capture endpoint: honeypot, validation, Zolato delivery, and a
  durable `[lead]` log line on every request. Returns 502 if nothing accepted the
  lead. `src/pages/api/lead.ts`.
- **`magnet:cta`** — CTA-style lead magnet section, CMS-droppable, low-friction
  (email by default), pre-tags every capture with `src:<magnet>` + author tags,
  POSTs to `/api/lead`. `src/components/sections/magnets/MagnetCta.astro`,
  registered in `src/lib/sectionRegistry.ts`.

### Example CMS usage
```jsonc
{
  "type": "magnet:cta",
  "theme": "primary",
  "data": {
    "eyebrow": { "text": "Free Download" },
    "heading": "Your Treasure Valley Home Exterior Calendar",
    "subheading": "Know exactly when to clean, seal, and blow out — month by month.",
    "highlights": ["Freeze-thaw timeline", "Roof-algae check reminders", "Sprinkler blowout dates"],
    "magnet": "seasonal-calendar",
    "tags": ["interest:maintenance-plan", "prop:residential"],
    "fields": ["email"],
    "submitLabel": "Send Me the Calendar",
    "disclaimer": "No spam. Unsubscribe anytime.",
    "successHeading": "On its way!",
    "successBody": "Check your inbox for the calendar."
  }
}
```

---

## The Lead Magnets collection — field reference

Where: **EmDash admin → Lead Magnets**. One entry per offer. Create it once, then
attach it to as many blog posts or pages as you like.

### What goes in each field

| Field | Control | What to put in it |
|---|---|---|
| **Title** | text | The offer as the reader would say it. `Boise Seasonal Exterior Care Calendar`, not `Calendar v2`. It is a heading on the page **and** the label in the post dropdown, so make it recognisable on its own. |
| **Offer type** | dropdown | `Download` hands over a file. `Reminder signup` captures the address and sends nothing. See below. |
| **What they get** | textarea | One or two plain sentences. The promise, not the pitch. No exclamation marks. |
| **Bullet points** | textarea, **one per line** | Three to five. Each one a concrete thing that is actually inside: `Sprinkler blowout window for the Boise valley`, not `Expert tips`. Blank lines are ignored. Hidden in the Compact layout. |
| **Download file** | media picker | Upload the PDF in **Media**, then pick it here. Required for a Download; leave empty for a Reminder signup. |
| **Button label** | text | What the button says. Say what they get: `Send me the calendar`. Defaults to `Send it to me` if blank. |
| **Cover image** | media picker | Optional. A thumbnail of the asset, shown beside the copy in the Card layout only. Portrait (4:5) reads best. |
| **Message after they submit** | textarea | Replaces the form once the email is captured. For a download: where the file went. For a reminder: when to expect to hear from us. Sensible defaults if blank. |
| **Layout** | dropdown | `Card` art beside the copy (default) · `Banner` full width, centred, no art · `Compact` tight, no art or bullets. |
| **Colour** | dropdown | `Teal` (default) · `Orange` · `Light tint` · `Muted`. A tint of the brand surface, not a second hero. |

**Status matters.** A magnet must be **published** to appear on the live site.

### Download vs. Reminder signup

- **Download** — the normal case. The visitor enters an email and the file is
  handed over **immediately**, in the same breath, rather than promised by email.
  That converts better and does not depend on outbound mail working. The lead
  still reaches the CRM, tagged `magnet:<slug>`, source `Lead Magnet: <Title>`.
- **Reminder signup** — a seasonal prompt with nothing to send back ("tell me when
  it's time to blow out the sprinklers"). No file needed. Reaches the CRM tagged
  `reminder:<slug>`, source `Seasonal Reminder: <Title>`. **The actual reminder is
  scheduled in Zolato, not here** — this only captures the opt-in.

A **Download with no file renders nothing at all**, deliberately: a half-written
magnet stays invisible instead of going live as an offer that cannot be fulfilled.
If a magnet is not showing up, that is the first thing to check.

### Attaching a magnet to a blog post

**Posts → (a post) → Lead magnet** is a dropdown of every magnet. Pick one, save,
done. One magnet per post; leave it blank for none.

> **The dropdown is a materialised list.** EmDash renders a dropdown only for a
> `select` field, and a select's options are stored on the field itself — there is
> no live "pick from a collection" control in the admin (its entry form has no
> renderer for reference fields at all; they come out as a plain text box, which
> is what this field used to be). So **after creating a new magnet, run
> `npm run magnets:sync`** to make it selectable. `npm run deploy` does it for you.
> A slug a post already points at is always kept in the list, even if the magnet
> was deleted, so saving a post can never silently detach its offer.

### Dropping a magnet on a non-blog page

Use the `magnet:offer` section in the page JSON, referencing the magnet by slug:

```jsonc
{ "type": "magnet:offer", "theme": "default", "data": { "magnet": "seasonal-care-calendar" } }
```

Presentation comes from the magnet's own Layout and Colour, so the same offer can
be a card in an article and a banner on a service page without being duplicated.

### Why the field labels read like instructions

Because that is the only place guidance can go. The EmDash admin entry form
(`FieldRenderer` in `@emdash-cms/admin`) passes a field's **label** to the input
and nothing else — there is no help-text or description channel for collection
fields. So the hint is folded into the label, and this table is the long version.
Field definitions live in `scripts/fix-magnet-fields.mjs`.

---

## Estimator pricing (`/estimate`)

The calculator's figures are a transparent ballpark model (base range × size/stories/
property multipliers, solar per-panel), **not** external data.

- **CMS-editable (live).** A **`pricing` singleton** collection exists in EmDash with a
  single `value` (json) field holding the `EstimatorPricing` shape. Edit it in the admin
  (Estimator Pricing) and the change is live at request time — confirmed end-to-end.
- **Code default / fallback:** `src/config/estimatorPricing.ts`. The page reads through
  `getEstimatorPricing()` (`src/lib/content.ts`), which returns the CMS singleton if
  present, else this default. The tool consumes the model as injected JSON.
- The `pricing` collection was created **additively via the schema API**
  (`POST /_emdash/api/schema/collections`) — no reseed, existing content untouched. To
  recreate on another environment, run `scratchpad/create-pricing-singleton.mjs`.

> Follow-up (nice-to-have): the admin edits pricing as one JSON blob. If Richard wants
> per-field number inputs, promote `value` to structured fields (services list + solar +
> multipliers) and map them back in `getEstimatorPricing()`. Deferred to his audit pass.

## Roadmap

1. ✅ Capture endpoint + `magnet:cta` block.
2. ✅ Real CRM adapter in `deliverLead()` — **Zolato**, live.
3. ✅ Lead Magnets collection + `magnet:offer` section + per-post attachment,
   so a new magnet is CMS config rather than a code change. ← **here**
4. Magnet *content*: no magnet files exist yet. The Seasonal Care Calendar is the
   intended first one. Everything to publish it is built and waiting on the PDF.
5. Interactive magnets on the same contract: Price Estimator is live; then
   roof/solar/gutter/bin calculators.
6. `/resources` hub page collecting all tools (SEO + internal-linking asset).
   The footer **Resources** column already links the estimator.
7. Placement engine: `offers` + `placements` collections → pop-ins (exit-intent /
   scroll / timed) controlled entirely from the CMS.
8. Lead scoring + `stage:`/`temp:` automation, and seasonal reminder campaigns
   built in Zolato off the `reminder:*` sources.
