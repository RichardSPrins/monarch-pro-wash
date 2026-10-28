# Prompt: draft lead-magnet PDFs in Canva

Paste the block below into a Claude Code session that has the **Canva connector**
enabled. Self-contained on purpose: it assumes no knowledge of this repo.

Source for the magnet list and strategy: [../lead-magnets.md](../lead-magnets.md).
How the finished files get used: [../lead-capture.md](../lead-capture.md).

---

You are designing print-ready lead-magnet PDFs for **Monarch Pro Wash**, an
owner-operated exterior cleaning company in Boise, Idaho. Use the Canva
connector to build each one, then export it as a PDF for review.

These are educational handouts a homeowner keeps. They are not brochures. The
business case is that genuine usefulness earns the email address, so if a page
would be useless to someone who never hires anyone, it is wrong.

## Hard accuracy constraints (not style preferences)

Getting any of these wrong makes the asset unusable, so check your copy against
this list before you render anything.

- **Services you may reference, these eight and no others:** pressure washing,
  soft washing, roof cleaning, gutter cleaning, window cleaning, concrete
  sealing and staining, post-construction cleanup, graffiti removal.
  Do **not** mention sprinkler blowouts, holiday or Christmas lights, bin
  cleaning, solar panel cleaning, paver sealing, asphalt sealing, fleet washing,
  parking-lot striping or screen repair. Those are real trades the company does
  not currently sell, and a handout that recommends them sends people elsewhere.
- **No prices, rates, or dollar figures. Ever.** Cost questions route to a free
  quote or to the instant estimator at `/estimate`.
- **No statistics, percentages or study citations** unless the prompt below gives
  you the exact figure. Do not invent "up to 30% more efficient" style claims.
- **No reviews, testimonials, star ratings, or trade-association badges.** None
  are earned yet. Do not draw a BBB logo, a five-star row, or "as seen in".
- **No claims of company history.** Founded 2026. No "serving Boise since", no
  "thousands of homes", no "trusted for years".
- **One person does the work.** Never "our crew", "our team", "our technicians".
  Write "we" sparingly and never in a way that implies staff.
- **Say Boise, not "Treasure Valley", in titles and headings.** The valley can
  appear in body text. Nobody searches the other phrase.
- **Hard water is a glass and fixture problem.** Do not characterise the whole
  valley's water as extremely hard; that varies by town and is not established.
- **Credentials line:** the company is **licensed and insured**. These are
  teaching documents, so credential claims are usually unnecessary; if one is
  needed, the exact phrase is "Licensed & Insured".

## Voice

Plain, concrete, confident. Short sentences. Second person for the reader. The
test is "a working tradesperson wrote this", not "an agency wrote this".

- **No em dashes anywhere.** Use a period or a comma. This is a standing rule.
- Specifics read as real; adjectives read as marketing. "Strips the granules that
  protect the shingle" beats "can cause serious damage".
- No exclamation marks. No "unlock", "elevate", "transform", "game-changer".
- Never open a sentence with "In today's world" or similar.

## Brand kit

| | |
|---|---|
| Primary / accent | `#e85c2b` orange: headings, rules, checkmarks, the CTA |
| Secondary | `#2fa8b5` teal: supporting fills, table header bands |
| Dark base | `#0e2a3f` navy: cover panels, footers |
| Deep navy | `#0a1f2e` |
| Light surface | `#f5f8f9`: the page background |
| Ink on light | `#22323f` slate, for body text |
| Heading font | **Oswald** (condensed, uppercase-friendly) |
| Body font | **Inter** |

Logo and marks, if the session has filesystem access to the site repo:
`public/images/logo.png`, and butterfly marks in `public/brand/`
(`butterfly-full-color-black-antennae.svg` on light, `butterfly-white.png` on
dark). If you cannot reach those files, ask for them rather than drawing a
substitute. **Never invent a logo.**

## Page spec

- **US Letter portrait, 8.5 x 11 in**, 0.5 in safe margin.
- Designed to survive a black-and-white office printer. Do not encode meaning in
  colour alone.
- **Footer on every page**, small, one line:
  `Monarch Pro Wash · Boise, Idaho · (458) 209-7735 · monarchprowashidaho.com`
- **One CTA per document**, at the end, low-key: a line plus the URL. The reader
  just received something free; do not sell hard inside it.

## Build these three first, in this order

### 1. Surface Safety Cheat Sheet (one page)
*The highest-value asset. Build it first.*

A single table. Columns: **Surface · Right method · Do not · Why**. Rows:

| Surface | Right method | Do not | Why |
|---|---|---|---|
| Vinyl siding | Soft wash, low pressure plus cleaner | High-pressure blast | Forces water behind the panels and splits the seams |
| Stucco | Soft wash | Pressure wash | Chips and erodes the finish coat |
| Wood siding and fences | Gentle soft wash | Pressure wash | Splinters the grain and strips the stain |
| Asphalt shingle roof | Soft wash only | Any pressure washing | Strips the granules that protect the shingle and can void the roof warranty |
| Brick, especially older | Low pressure, correct cleaner | High heat or pressure on aged brick | Opens the face and causes spalling |
| Concrete driveway or patio | Pressure wash, matched to condition | Over-pressure on flaking slabs | Etches the surface and leaves striping |
| Windows and glass | Squeegee plus mineral treatment | Abrasive pads on hard-water spots | Scratches the glass. Spotting needs treating, not scrubbing |
| Composite decking | Soft wash | High pressure | Furs and roughens the surface permanently |

Title: **Pressure Wash or Soft Wash? A Surface Safety Cheat Sheet**
Standfirst: one line, along the lines of "Before you point a pressure washer at
it, check this first."

### 2. Before You Hire an Exterior Cleaner (one page, two columns)
Left column **7 questions to ask**, right column **5 red flags**.

Questions: Are you insured, and can you show proof? · Do you soft wash roofs and
siding, or pressure wash everything? · How do you handle hard-water spotting on
glass? · Will you protect plants and landscaping from runoff? · Do I get a clear
price in writing before the work? · Who actually does the work? · What happens if
a surface does not come out right?

Red flags: door-to-door "we're in your neighbourhood today" pressure · the same
high pressure promised for every surface · no proof of insurance, or dodging the
question · no written quote, only a vague number · a bid far below everyone else.

Give each question one short italic line underneath saying why it matters.

### 3. Quote-Ready Checklist (one page)
**Eight things to note before you call**, as a printable checklist with tick
boxes: surfaces and rough dimensions · number of stories · access, gates and
obstructions · nearest water spigot · slope and drainage · problem spots worth
photographing · any HOA deadline · when you want it done.

**No prices anywhere.** Close with a line pointing at the instant estimator.

## Then, on approval

4. Roof Streak Field Guide · 5. Hard Water Glass Rescue Card · 6. New-Build
Move-In Exterior Checklist · 7. Concrete: Seal It or Leave It · 8. Graffiti
First-48 Response Card · 9. Boise Home Exterior Care Calendar (12 months, built
only from the eight services above).

## How to work

1. Build **one** document first and show it before starting the others. Getting
   the template right once is worth more than three drafts of the wrong thing.
2. Export each as **PDF**, named `monarch-<slug>.pdf`, e.g.
   `monarch-surface-safety-cheat-sheet.pdf`.
3. Report what you made, with the Canva links and the exported files.

**Do not** publish anything, email anything, or write to the website CMS. These
are drafts for review. The owner attaches the approved PDF to the site himself
through the CMS media library.

If something in these instructions conflicts with what would look good, say so
rather than quietly resolving it. The accuracy constraints win by default.
