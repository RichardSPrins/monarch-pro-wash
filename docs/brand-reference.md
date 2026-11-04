# Monarch Brand Reference

Compiled 2026-10-25, corrected 2026-10-27. Verified against the live site and
repo rather than memory. Written to be pasted into other sessions and tools as
context, so it is deliberately dense and self-contained.

---

## 0. Brand architecture

**Monarch Property Services, LLC** is the legal entity and the **umbrella**. It
is deliberately generic so that any property service can sit under it: a pivot,
a new line of work, or an acquired business, without renaming anything.

**Monarch Pro Wash** is the **flagship public brand** and the only one with a
website today.

The split between them is **by line of work, not by customer type**:

| Brand | Covers | How leads arrive |
|---|---|---|
| **Monarch Pro Wash** | ALL exterior cleaning, residential **and** commercial, inbound or outbound, from any marketing | This website, and all Pro Wash marketing |
| **Monarch Property Services** | Commercial contracts won by hand for **non-wash** work: property turns, cleanouts, maintenance | Never through the website. Entered in the CRM directly |

A commercial pressure-washing job is **Monarch Pro Wash**, not Property
Services. Customer type is irrelevant to the split.

One shared CRM (Zolato) serves both. Every lead carries a `Brand` custom field.
Everything from this website is `Monarch Pro Wash` unconditionally.

---

## 1. Business identity

- **Legal entity:** Monarch Property Services, LLC. Single-member LLC, no employees.
- **DBA / operating name:** Monarch Pro Wash.
- **Founded:** 2026. No operating history. Pre-revenue at time of writing.
- **Owner-operator:** Richard Prins. The person who quotes the job does the job. No subcontractors, no call centre.
- **Tagline:** Not formally defined. Closest approved line is the site description below.
- **What we do:** Owner-operated exterior cleaning in Boise, matching the method to the surface so nothing gets damaged, with the price agreed in writing before work starts.
- **Site description (approved):** "Insured, owner-run exterior cleaning for Boise and the Treasure Valley. Pressure washing, soft washing, roof, gutter and window cleaning, with the price up front."

**Service area.** Based in Boise, Idaho 83706. Thirteen towns: Boise, Meridian,
Nampa, Eagle, Caldwell, Kuna, Star, Middleton, Garden City, Emmett, Payette,
Melba, Mountain Home. Five have full service-in-area pages: Boise, Meridian,
Nampa, Eagle, Caldwell.

**Address policy.** Monarch operates from a home address. The street is NOT
published anywhere, removed from the footer and the LocalBusiness JSON-LD on
2026-10-21. ZIP published as 83706 (5-digit; the +4 identifies the house). GBP
should be a service-area business with the address hidden. Never a PO box,
mailbox or virtual office.

**Hours.** Monday to Friday, 8:00 AM to 5:00 PM. No weekends.

---

## 2. Services

**Published and sellable (eight):** pressure washing, soft washing, roof
cleaning, gutter cleaning, window cleaning, concrete sealing and staining,
post-construction cleanup, graffiti removal.

Pressure and soft washing are the core. Roof cleaning is the highest-value
residential job. Graffiti removal and post-construction are the
commercial-leaning ones.

**In the CMS but PARKED. Do not market or reference (ten):** sprinkler blowouts
(seasonal), Christmas lights (seasonal), bin cleaning (needs a bin truck), solar
panel cleaning (deferred), paver sealing (folded into concrete sealing), asphalt
sealing (needs a rig), parking lot striping (needs a rig plus ADA liability),
fleet vehicle cleaning (needs water reclamation), screen repair (a fabrication
trade), surface treatment (folds into sealing).

Caution: concrete-sealing-staining is published pending confirmation that
sealing does not require Idaho contractor registration.

**Tiers / packages:** not yet defined. A membership plan is intended and is
being set up in Zolato; pricing book and membership terms not finalised.

**Offer:** 10% off your first service. Canonical sentence: "New customers get
10% off their first service."

---

## 3. Target audience

- **Primary:** residential homeowners across the Boise valley. Two sub-groups: older neighbourhoods with mature trees and organic staining (North End, the Bench), and new-subdivision buyers in Meridian and Eagle with construction dust and uncured concrete.
- **Secondary:** commercial. Graffiti removal for Boise businesses and post-construction cleanup are the entry points. Still Monarch Pro Wash.
- Also addressed: new-build move-ins; properties near farmland in Nampa and Caldwell where field dust films windows and siding faster.
- **HOA and property managers:** identified as higher-ticket but deferred. No commercial or HOA page exists.
- **Who we do not serve:** not formally defined. Implicitly, work needing equipment Monarch does not own (see parked services), and anything outside the thirteen towns, though the standing line is "Ask anyway."

---

## 4. Visual identity

**Logo.** Monarch butterfly mark plus MONARCH / PRO WASH wordmark. Variants:
full colour with black antennae, full colour with white antennae, all-white,
all-dark (`public/brand/butterfly-*.svg|png`). Horizontal lockups in the media
library. A commissioned footer motif illustration sits flush to the footer base.

**Primary palette**

| Token | Hex | Use |
|---|---|---|
| Orange | `#e85c2b` | Accent: headings, rules, checkmarks, CTAs |
| Orange light | `#f0764a` | Buttons on dark surfaces |
| Orange muted | `#2a1a12` | Subtle orange-tinted dark background |

**Secondary palette**

| Token | Hex | Use |
|---|---|---|
| Teal | `#2fa8b5` | Supporting fills, table header bands |
| Teal light | `#6fc4cd` | |
| Teal ink | `#06303a` | Text on a teal surface |

**Surfaces — the system is DARK-FIRST**

| Token | Hex | Use |
|---|---|---|
| Navy base | `#0e2a3f` | Default sections, header |
| Deep navy | `#0a2233` | "muted" theme |
| Footer / inverse | `#0a1f2e` | Footer, dark bands |
| Light surface | `#f5f8f9` | "alt" theme sections |
| Light text | `#e7eef2` | On dark |
| Slate ink | `#22323f` | On light |

**Typography.** Headings: **Oswald** (condensed, uppercase-friendly). Body: **Inter**.

**Imagery.** The site ships with **no photography**. This is the biggest known
quality gap; full detail in `docs/image-audit.md` (52 hero slots, 24 feature
rows, one owner portrait, before/after reserved and hidden). Specs: heroes
2400px minimum, 4:3 slots 1200x900, owner portrait 1200x1500. Images sit on navy
under a 60% dark overlay, so bright high-contrast originals survive and flat
grey ones disappear.

Stock rules: never for before/after, the owner portrait, or credential badges.
No visible faces (a stock person becomes "the owner" in a visitor's mind). No
other company's branding. Nothing implying crews or fleets. Nothing
misrepresenting the high desert (no lush lawns, no wet pavement). Alt text names
the work and the town.

**Aesthetic in five words:** dark, confident, plain, local, uncluttered.

---

## 5. Verbal identity / voice

**Tone.** Blue-collar professional. A working tradesperson wrote this, not an
agency. Plain, confident, local, scannable.

**Five adjectives:** plain, concrete, confident, unhurried, honest.

**How it speaks.** Short sentences. Second person for the reader, "we" and "our"
for Monarch, used sparingly and never implying staff.

**The governing principle, verbatim:**
> "Specifics read as real; adjectives read as marketing."

So "strips the granules that protect the shingle" beats "can cause serious damage."

**We use:** soft wash, pressure wash, matched to the surface, the price up
front, in writing, no obligation, the owner does the work, make it right, one
call for the whole property, ask anyway.

**We avoid:**

- **Em dashes. Banned outright.** Use a period or a comma. Applies to prompts written for other tools too, because models mirror the register of the prompt.
- Exclamation marks.
- "Unlock", "elevate", "transform", "game-changer", "In today's world".
- **"Treasure Valley" in titles and headings.** Almost nobody searches it. Boise in titles; the valley may appear in body copy.
- Plural "crew", "team", "our technicians". Monarch is one person.
- "Top Rated" or any rating claim. No reviews are real yet.
- "15 years cleaning Boise exteriors" — false. It is fifteen years in the trades BEFORE Monarch.
- Hard water framed as a valley-wide claim. It is a glass and fixture problem. Nampa and Caldwell are only moderately hard.
- Any unearned badge: BBB, PWNA, UAMCC, Google rating. The certifications row is empty on purpose.
- Pricing figures in guides and print. Cost routes to a free quote or the estimator.
- Invented statistics and percentages.

**Emoji:** not used anywhere in site copy or guides.

**Special syntax:** `==word==` marks accent-coloured emphasis in CMS copy.

---

## 6. Positioning

**The spine:** owner-operated accountability plus the outcome (curb appeal).

**Important caveat:** surface-matched / no-damage is **table stakes** in this
market; a local competitor says nearly the same thing on their homepage. It
supports the pitch but cannot be the wedge. The wedge is that the same person
quotes and performs the work.

**Core promise — The Monarch Standard**, badge "Make It Right", exact wording:
> "The goal is a full, thorough clean on the first visit. If any surface we cleaned is not right, tell us and we come back to make it right. No fine print and no runaround."

A workmanship standard only. **Not** money-back, **not** a rain guarantee, no
time window. The Terms page deliberately adds no notification deadline, because
the site promises "no fine print."

**Beliefs.** Match the method to the surface, not the schedule. Treat the cause
rather than rinsing the symptom. Never display a badge you have not earned. Say
when something cannot be fixed.

---

## 7. Key messages

- **Homepage H1:** "Pressure Washing & Exterior Cleaning in Boise, ==Done Right the First Time=="
- **Homepage eyebrow:** "Boise & the Treasure Valley · Fully Insured & Owner-Operated"
- **Homepage trust badges:** Same Day Estimates · Fully Insured · Commercial & Residential
- **Primary CTA, site-wide:** "Get My Free Quote"
- **Secondary CTA:** "Try the Instant Estimator"

**Closing CTA variants** (rotated so pages do not read identically), each ending with the 10% sentence:

1. "Ready to see the difference?" / "Get a free quote with your price up front, from the person who will be doing the work."
2. "Ready for a cleaner property?" / "One clear price up front, no obligation, and the owner on site."
3. "Let's get your property looking right" / "Free quote, clear price, and no pressure to book."

**Why-Monarch pillars:** Fully insured, and the owner does the work · Your
property looks cared for again · Fifteen years in the trades · Soft wash, not
just power wash · One call for the whole property.

**Process headings in rotation:** "How It Works" / "What Happens After You Call" / "How a Monarch Job Runs".

**Elevator pitch:** not formally written. Nearest approved formulation is the site description in §1.

---

## 8. Social media bios

- Instagram: **Not yet defined.**
- Facebook: **Not yet defined.**
- Nextdoor: **Not yet defined.**
- Google Business Profile description: **Not yet defined.** GBP is not set up; `gbp_url` is empty in the CMS. Flagged as the biggest outstanding lever for a local service business.
- Other platforms: **Not yet defined.**

---

## 9. Domains and handles

- **Website:** monarchprowashidaho.com (canonical `www.`). Cloudflare Workers. A www DNS cutover off Squarespace was the last launch item.
- **Worker URL:** monarch-pro-wash.extensiblmedia.workers.dev
- **Instagram:** instagram.com/monarchprowashidaho
- **Facebook:** facebook.com/profile.php?id=61594924754237 (numeric, no vanity handle secured)
- Nextdoor, YouTube, TikTok, X, LinkedIn: **Not yet defined.**

**Email — Zoho hosted, strict DMARC**

- `inquiries@monarchprowashidaho.com` — public business address and lead notification inbox.
- `richard@monarchprowashidaho.com` — personal.
- `noreply@monarchprowashidaho.com` — outbound notification sender.
- `info@` appeared once as a hardcoded leftover and was corrected 2026-10-22. Business inquiries always go to `inquiries@`.

DNS: MX Zoho. SPF `v=spf1 include:zohomail.com ~all`. DMARC
`v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s`. Never enable Cloudflare Email
Routing on the apex. **Strict alignment plus p=reject means any third-party
sender, including Zolato campaigns, is REJECTED outright, not junked**, until
DNS work is done.

**CRM:** Zolato. Leads post to the public v1 Leads API. Zolato merges leads by
contact within 72 hours.

---

## 10. On-brand copy examples

**Guarantee body** (approved, verbatim on site and in Terms §16):
> "The goal is a full, thorough clean on the first visit. If any surface we cleaned is not right, tell us and we come back to make it right. No fine print and no runaround."

**Coverage note** (approved):
> "Outside those towns? Ask anyway. If we are already working nearby that week, we can usually fit you in."

**Why-item body**, as an example of specifics over adjectives:
> "The person who quotes your job is the person who shows up to do it. Fully insured, with proof any time you want to see it. No subcontractors and no call center."

**Glossary entry**, as an example of the explanatory register:
> "Spalling. Concrete flaking or popping off in thin layers, usually from water freezing inside the surface and expanding. Cleaning reveals it. Cleaning does not cause it, and no amount of washing repairs it."

**Photo-quote promise**, as an example of a hedged offer:
> "Take a picture of the driveway, the roofline, the siding, whatever you want cleaned. We will come back with a price, usually the same day. If we need to see it in person first, we will tell you that instead of guessing."

**Consent disclosure** (exact; must be DISPLAYED wherever it is transmitted; version 2026-10-19):
> "By submitting this form, you agree that Monarch Pro Wash may contact you by phone, text message, and email about your request, including by automated means. Consent is not a condition of purchase. Message and data rates may apply. Reply STOP to opt out at any time."

**Approved guide titles:** Surface Safety Cheat Sheet · Before You Hire an
Exterior Cleaner · Quote-Ready Checklist. All three produced from a brief and
approved without content changes.

---

## 11. Off-brand / rejected

The standing verdict on the original ingested copy:
> "It reads like a bad explanation story when it should be a professional overview of identifying the customers pain points and problems in a structured and well laid out easy to read narrative way that boosts conversions first over anything else."

Explicitly rejected:

- "AI slop", redundant FAQs, and em dashes — named together as the three things to eliminate.
- A previous agency-style rewrite, post-mortemed for being too writerly: "Abstract editorial headlines… brand-agency voice, not local-pro voice. H1 led with an abstract 'Standard' instead of the keyword. Elevated prose where contractors use short, concrete, scannable lines."
- "Treasure Valley hard water" as a claim — "a bit much."
- "Treasure Valley" in titles — "not many people use 'Treasure Valley' in google searches."
- **Deriving a customer name from their email address** (e.g. "Richardsprins" from richardsprins@). Rejected as manufactured data that looks typed by the customer. Forms ask for a name instead.
- **Lead magnets with no capture attached.** Rejected once the reasoning was corrected: "the point is to capture leads."
- Placeholder copy that shipped and had to be removed: "(Sample review, replace in the CMS.)", "This is a coverage note", "Demo Contractor", "Quality contracting services you can trust", and a stock roofing-crew photograph on a pressure-washing site.

---

## 12. Other brand decisions

**Fully insured, NEVER licensed. Settled 2026-11-03, and this is final.**
Idaho's contractor registration covers construction, remodeling and improvement
work. Exterior cleaning does not fall under it at **any** job value, including
above the $2,000 threshold it is usually quoted with. So there is no licence for
this work to hold, and "licensed" is a credential that does not exist rather
than one arriving late. Use **"Fully Insured"**. Offer proof of insurance on
request. Never write "Licensed", "Licensed & Insured" or a licence number.

This reverses a 2026-10-18 direction (and a 2026-10-27 note in this file) that
said the opposite, on the premise that the licence was being obtained. It was
not obtainable. The claim has now flipped twice and 52 pages moved each time, so
the reasoning lives in `docs/decisions/0002-insured-not-licensed.md` - read it
before changing this a third time.

**Reviews.** Three testimonials are live, bylined "Sample Review" with the
disclaimer "Sample reviews, shown while we collect feedback from our first
customers." Honestly labelled, so not a fake-review problem, but the byline
advertises having no customers. Replace with three real ones or hide them.

**The daughter's memorial story.** Sacred, not marketing. Do not surface it in
any copy without explicit instruction. The About page is the only place a
founding story belongs, and only the public version.

**"Family owned"** is used on the About page only, where the founding story
gives it context. Deliberately off on service pages, because a single-member LLC
with no employees overclaims with it.

**Per-town accuracy rules are binding.** Each town has a banned-subdivision-name
list and verified-only hard-water figures in the vault reference docs.
Regenerating local detail from scratch reintroduces errors; mine the existing
vault pages instead.

**Estimator framing.** Returns a ballpark range, never a quote. Non-binding on
both sides; the Terms page says so explicitly.

**Guides are gated.** Name and email, with the PDF handed over immediately in
the browser rather than promised by email. A soft gate: the file URL is in the
page source.

**Customer photos.** Submitted through `/photo-quote`, stored privately,
auto-deleted after 90 days, never served through the public media endpoint.

**Copy governance.** Source corpus at
`~/Documents/brain/second-brain/output/monarch-pro-wash/website-copy/` (227
files). The vault still contains "Licensed & Insured" in 8+ places and the false
"fifteen years cleaning Boise exteriors" line, so anything mined from it must be
corrected in transit.
