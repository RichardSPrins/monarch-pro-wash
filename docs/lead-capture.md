# Lead Capture

How a visitor becomes a lead: every capture surface on the site, the single
endpoint they all share, what happens to a lead after it is captured, and what
is deliberately not built yet.

**Scope.** This is the *system* doc: the plumbing, the contract, and the rules.
For the lead-magnet library, the CMS field reference and the magnet strategy,
see [lead-magnets.md](./lead-magnets.md). That doc owns the offers; this one owns
the pipe they go down.

---

## The model in one line

```
form / magnet / estimator  ->  submitForm()  ->  POST /api/lead
                                                      |
                                      normalize + tag + consent
                                                      |
                              +-----------------------+------------------+
                              |                       |                  |
                         Zolato CRM            email notification    console log
                          (primary)              (secondary)          (always)
```

One endpoint, many front doors. Adding a capture point means POSTing the agreed
shape to `/api/lead`; it never means writing new delivery code.

---

## Capture surfaces (what exists today)

| Surface | Component | Collects | `source` token |
|---|---|---|---|
| Hero quote form | `forms/SplitHeroContactForm.astro` | name, phone, email, service | `contact` |
| Service quizzes | `forms/QuizForm.astro` + `lib/siaQuizzes.ts` | guided answers + contact | `quote` |
| Contact page | `forms/EmbeddedForm.astro` (Zolato embed, with fallback) | Zolato's own form | n/a, posts to Zolato directly |
| Contact section | `sections/contact/ContactHoursMapForm.astro` | name, phone, email, message | `contact` |
| Instant estimator | `pages/estimate.astro` | property details + contact | `magnet:price-estimator` |
| Blog lead magnet | `blog/PostMagnet.astro` | email only | `magnet:<slug>` / `reminder:<slug>` |
| Magnet section | `sections/magnets/MagnetOffer.astro` -> `PostMagnet` | email only | as above |
| Legacy magnet CTA | `sections/magnets/MagnetCta.astro` | email (configurable) | `magnet:<slug>` |
| Newsletter CTA | `sections/cta/CTANewsletter.astro` | email | `form` |

**The contact page is the exception.** It embeds Zolato's own hosted form, which
posts straight to Zolato and never touches `/api/lead`. The local fallback form
renders only if the embed fails to load, and *that* one does use the endpoint.
So a contact-page lead can arrive by either route depending on the embed.

Both routes attribute a brand, by different mechanisms. See **Brands** below.

---

## Brands (Zolato, Nov 2026)

Monarch Property Services, LLC is the main company. **Monarch Pro Wash is a
brand under it.** Estimates, invoices, emails and texts go out under the brand;
texts still come from the one business number.

There are two ways a lead gets a brand:

1. **A brand-specific Lead Intake form** (Settings -> Lead Intake -> pick the
   brand -> its own form link, embed code and QR code). Leads from such a form
   are attributed automatically. This is how the contact-page embed works.
2. **The `brand` field on the public Leads API**, which is how every other
   surface here does it.

**The public Leads API carries a brand as of 2026-11-04.** `brand` is a real
top-level field. For about 24 hours it was not: probing on 2026-11-03 returned
`422 "unknown field"` for `brand`, `brand_id` and `form_id`, and Zolato
confirmed API keys carried no brand binding. Both are now superseded. If you
are reading an older note that says the API cannot do this, it is out of date.

`GET /api/public/v1/me` lists the brands and their ids:

| Brand | id | Main |
|---|---|---|
| Monarch Property Services, LLC | `62ddc91f-5ce1-4ac1-b6fc-f5046edb1560` | yes |
| Monarch Pro Wash | `5b826eb9-cdd8-4ca2-bfba-5a53b1918e67` | no |

**We send the name, not the id.** A name keeps `brandFor()`'s open-ended
pass-through meaningful, is legible in logs, and matching is case-insensitive.
Tested end to end on 2026-11-04:

| Sent | Result |
|---|---|
| `"Monarch Pro Wash"` | `201`, filed under the Pro Wash brand |
| `"monarch pro wash"` | `201`, same brand - case-insensitive confirmed |
| `"Some Acquired Co"` | `201`, `brand: null` - files under the **main company**, value kept on the note |

That last row is the one to remember: **an unknown brand name does not land
under its own name.** It falls to the LLC. A genuinely new brand has to be added
in Zolato first, so the pass-through preserves intent for a human to act on
rather than routing anything by itself.

Omitting `brand` entirely also files under the main company, which is why
`brandFor()` always returns a value instead of leaving the field off. Website
leads are Pro Wash work and must not land on the LLC.

So both routes now attribute a brand, and the divergence in the table above is
closed:

| Route | Surfaces | Brand attribution |
|---|---|---|
| Zolato intake embed | contact page | Automatic, by Zolato |
| `/api/lead` -> public API | everything else | `brand: "Monarch Pro Wash"`, sent on every lead |

The `Brand` custom field that used to carry this was a workaround for the
missing field and has been removed, so it is not duplicated on every note.

### Workflow scoping

Each Zolato automation has a "Runs for" box, and a brand-scoped follow-up only
reaches leads carrying that brand. The brand has to be set at **intake**,
because the follow-up fires on lead creation, long before any job exists to bind
a brand to. Now that every surface sends it, "Runs for: Monarch Pro Wash" on
new-lead follow-ups is safe and will reach the magnets, estimator, photo quote,
triage quiz and native forms.

Before 2026-11-04 it was not safe: those surfaces arrived unbranded and a
brand-scoped follow-up would have skipped them entirely.

### An unbranded form speaks as the legal entity

The pre-Brands contact form reported `brand: null`, and Zolato falls back to the
**legal entity name** for an unbranded form. The practical effect was the quote
form on a Monarch Pro Wash site introducing itself as "Monarch Property
Services, LLC", including in the SMS and email consent checkboxes the visitor
ticked. That is the consent record naming a different sender than the one who
would actually text them.

Swapped to the Pro Wash brand form `R0fpqk_qsFrbJb6UH0VEPNyh` on 2026-11-03
(`scripts/pages/rebrand-contact-embed.mjs`). The form id is **not** an env var:
it lives in the `contact` page's CMS row and in `CONTACT_EMBED` in
`scripts/copy-prose.mjs`. `ZOLATO_API_KEY` was unaffected.

**Auditing which brand a form speaks as:** `GET
https://zolato.ai/api/intake/form/<token>` needs no auth and returns
`business_name`, `brand`, the field list and both consent strings. Fastest way
to check a form before shipping it.

Our own consent constant (`src/content/copy/consent.ts`) names Monarch Pro Wash
and is correct, so the `/api/lead` path needs no consent change.

---

## The contract: `POST /api/lead`

Send JSON. Everything is optional except one means of contact.

```jsonc
{
  "name": "...", "email": "...", "phone": "...",     // contact keys
  "address": "...", "city": "...",                   //   "
  "source": "magnet:seasonal-calendar",              // what they did
  "magnet": "seasonal-calendar",                     // magnet slug, if any
  "tags": "src:magnet,svc:roof-cleaning",            // string or array
  "page": "/blog/black-streaks-on-roof",             // where from
  "company_website": "",                             // HONEYPOT - must stay empty
  "...anything else": "..."                          // lands in `answers`
}
```

**Field handling.** The five contact keys are lifted out; `source`, `magnet`,
`tags`, `page` and the honeypots are consumed as metadata; **every other key
falls into `answers`** and is forwarded to the CRM as a labelled custom field.
That is deliberate: a new quiz question needs no endpoint change.

**Responses**

| Status | Body | Means |
|---|---|---|
| 200 | `{ok:true}` | accepted by at least one destination |
| 200 | `{ok:true}` | honeypot tripped - *silently discarded* |
| 400 | `{ok:false,error:"invalid_json"}` | body was not JSON |
| 422 | `{ok:false,error:"missing_contact"}` | no email and no phone |
| 502 | `{ok:false,error:"delivery_failed"}` | nothing accepted it |

The 502 matters. This endpoint used to answer `{ok:true}` while every adapter
failed, so leads vanished while the UI said "thanks, we'll be in touch". Treat a
502 as a real outage, not noise.

> **Known wrinkle.** The handler returns 502 when `deliverLead()` *returns* false,
> but its outer `catch` returns **200** with the comment "still 200 so the visitor
> sees success". Both adapters swallow their own errors and return booleans, so
> that catch is effectively unreachable today - but the two paths disagree about
> what a failure should look like, and if an adapter ever throws past its own
> try/catch the 502 contract silently breaks. Worth reconciling.

---

## Tags

Namespaced, low-cardinality, and they mirror the site's own slugs so a tag is
always derivable from a URL.

| Namespace | Values | Set by |
|---|---|---|
| `src:` | `magnet`, `reminder`, `<magnet-slug>` | the capturing component |
| `svc:` | the 18 service slugs | the page / quiz |
| `area:` | the 13 town slugs | the page |
| `prop:` | `residential`, `commercial`, `hoa`, `manufactured` | derived from a quiz answer |
| `temp:` | `cold`, `warm`, `hot` | derived from timing/timeline wording |
| `ad:` | `google`, `facebook` | derived from UTM + click ids |
| `campaign:` | slugified `utm_campaign` | derived |
| `interest:` | `maintenance-plan`, `sprinkler-blowout`, … | author-set |
| `stage:` | `subscriber`, `lead`, `quote-requested`, `customer` | CRM-side, not set here |

`deriveTags()` adds `prop:`, `temp:`, `ad:` and `campaign:` automatically, and
only when the caller has not already set that namespace - an explicit tag always
wins over a guess.

**Tags vs. custom fields.** Tags are for segmentation and automation triggers, so
they must be enumerable. Per-contact *values* (address, sq ft, stories, estimate
range, timeline, quiz answers) are custom fields, not tags.

---

## Attribution

`lib/utm.ts` captures `utm_*`, `gclid` and `fbclid` on first touch and stores
them for the session. `submitForm()` merges them into **every** payload before
posting, so attribution survives a visitor who lands on an ad, reads three
articles, and converts on a fourth page. Explicit payload fields and
`hiddenFields` both override them.

---

## Consent

One constant, `CONSENT_TEXT` in [src/content/copy/consent.ts](../src/content/copy/consent.ts),
is both **displayed** next to every submit control and **transmitted** to Zolato
as `consent.text`. Neither side keeps its own copy, so the record cannot drift
from what the visitor actually saw.

Zolato requires `consent.text` whenever sms or email consent is asserted: "the
exact wording the person agreed to". Email consent is only claimed when there is
an address, sms only when there is a phone.

> **Rule: never assert consent from a form that does not display the disclosure.**
> If you add a capture point, it renders `CONSENT_TEXT` or it does not claim
> consent. There is no third option.

`CONSENT_VERSION` is dated. If the wording changes, bump it - previously
captured consent was given to the old text, not the new one.

---

## Anti-spam

- **Honeypot** - a hidden `company_website` field. Filled means a bot; the
  endpoint answers `200 {ok:true}` and discards it, so the bot sees success and
  moves on. Both `company_website` and `companyWebsite` are checked, because the
  forms render one spelling and external callers posted the other, which left
  the server-side trap dead for direct POSTs.
- **Minimum viable contact** - no email and no phone is a 422.
- **No rate limiting.** Deliberate for now, but it is the obvious next gap:
  nothing stops a script posting valid leads in a loop. Zolato's own limits (60/min,
  1,000/day) are the only ceiling, and hitting them would drop *real* leads too.

---

## Destinations

Tried in order; a lead only needs **one** to succeed.

**1. Console log — always, first, unconditional.**
`console.info("[lead]", …)` runs before any adapter, so the full normalized lead
is in `wrangler tail` / Cloudflare logs even if everything downstream is broken.
This is the backstop that makes a 502 recoverable rather than fatal.

**2. Zolato — primary.**
`POST https://zolato.ai/api/public/v1/leads`, bearer auth.

Accepted top-level fields, established by probing the endpoint's validation
errors: `name, phone, email, address, service, message, source, consent,
custom_fields`. Anything else is rejected with a 422 naming the field, which is
why all routing detail goes into `custom_fields` under human-readable labels -
Zolato prints those keys verbatim on the lead.

Two behaviours worth knowing:

- **It merges by contact.** Three posts with different `source` values came back
  as one id with `status:"merged"`. The same person filling two forms is one
  lead with both histories, not two records.
- **It returns success for almost anything, including an empty body.** A broken
  payload looks identical to a good one. A `201` carrying
  `status:"needs_review"` means it could not identify a lead, so the adapter
  treats that as a failure rather than letting it pass as delivered.

**3. Email — secondary notification.**
Cloudflare Email Sending via the `EMAIL` binding to `LEAD_NOTIFY_TO`, with
Reply-To set to the lead's own address so a reply reaches the customer. This is
a heads-up, not the system of record.

### `source` -> what shows in the CRM

`zolatoSource()` maps the internal token to the label on the lead. Everything
used to arrive as the literal string `"Website"`, which is true of every lead
here and therefore told you nothing.

| internal | shown in Zolato |
|---|---|
| `magnet:price-estimator` | `Instant Estimator` |
| `magnet:<slug>` | `Lead Magnet: <Slug>` |
| `reminder:<slug>` | `Seasonal Reminder: <Slug>` |
| `contact` | `Contact Form` |
| `quote` | `Quote Request` |
| `form` | `Website Form` |
| anything else | titleized as-is |

An unrecognised token is titleized rather than discarded, so a new capture point
shows up readable without editing this function.

---

## Environments

There is **no staging**. D1, R2 and the CRM are all production, in dev as well.

| | Production | Local dev |
|---|---|---|
| Database | real D1 (`remote: true`) | **the same real D1** |
| Media | real R2 (`remote: true`) | **the same real R2** |
| Zolato | `wrangler secret` | `.dev.vars` (gitignored) |
| Email | `EMAIL` binding | **not available** - `send_email` has no `remote: true` and is not simulated locally |

So in dev, Zolato is the only working destination, and it is the *real* CRM.
Because Zolato merges by contact, an untagged local test would fold itself into
a real person's record with nothing afterwards to say which notes were which.

**Dev traffic therefore self-identifies at both ends:**
- `source` is prefixed `[DEV]`, which is what shows in the lead list you scan.
- an `Environment: LOCAL DEV — test lead, safe to delete` custom field is written
  onto the record itself.

**Always test with a throwaway address, never your own.**

### Enabling local capture

```sh
# .dev.vars (gitignored)
ZOLATO_API_KEY=<key>
```

Restart dev. Without it, `deliverLead()` finds no destination and returns 502 -
the visitor still gets their file, which is deliberate, but nothing reaches the
CRM.

### Secrets

`ZOLATO_API_KEY` is a credential. `npx wrangler secret put ZOLATO_API_KEY` for
production — **never** in `wrangler.jsonc` `vars`, which is committed to git.
Cloudflare never returns a secret's value after it is written, so treat
`.dev.vars` and your password manager as the only readable copies.

---

## Adding a new capture point

1. Render `CONSENT_TEXT` next to the submit control. Not optional.
2. Include the honeypot field, empty.
3. POST to `/api/lead` with at least an email or phone.
4. Set a meaningful `source`. Add a case to `zolatoSource()` only if the
   titleized default reads badly.
5. Pass `tags` for anything the page knows that the payload does not imply -
   `svc:`, `area:`, `interest:`.
6. Everything else can just be extra keys; they become labelled custom fields.
7. Handle a non-2xx honestly. A magnet still hands over its file on a 502,
   because the visitor kept their side of the exchange; a quote form should say
   something went wrong.

---

## Planned, not built

Roughly in the order they are worth doing.

1. **Rate limiting** on `/api/lead`. The real gap. Per-IP, backed by KV or
   Durable Objects.
2. **Reconcile the 502 / 200 disagreement** in the POST handler (see above).
3. **Email marketing and the Zolato loop.** Capture is live; sending is not, and
   it is blocked on DNS rather than on code. Own section below.
4. **Lead scoring** and `stage:` automation, once there is enough volume for the
   thresholds to mean anything.
5. **Placement engine.** An `offers` + `placements` collection mapping
   trigger -> magnet -> where, so pop-ins (exit-intent, scroll depth, timed) are
   CMS config rather than code. The magnets collection is the half of this that
   already exists.
6. **`/resources` hub** collecting every tool and download. The footer Resources
   group already links the estimator. **Built 2026-10-22.**
7. **Chatbot / other channels.** Post the normalized shape with its own `source`
   and it flows through unchanged. No new CRM code.
8. **Draw-on-photo Christmas light quoting.** Own section below. Blocked on the
   service launching, not on the build.

---

## Draw-on-photo Christmas light quoting — IDEA, NOT SCHEDULED

Richard's note, 2026-11-02. Recorded here so it surfaces when the service
launches rather than living in a chat log.

**The idea.** A visitor uploads a photo of each side of the house, draws on each
photo WHERE they want lights, picks the type, colour and whether it is a
seasonal install or a permanent system, and gets a **general** quote straight
away.

### Why it is worth building

Christmas light quoting is the worst fit for a phone call of anything Monarch
sells. The customer cannot describe a roofline, and the installer cannot price
one without seeing it, so every job needs a site visit before a number exists.
A drawn line on a photo collapses that into one step, at the exact moment the
customer is excited about it, in a season where the booking window is weeks
long and competitors are quoting slowly.

It is also the only service where the customer knows precisely what they want
and has no vocabulary for it. Drawing is the right input.

### Hard dependency

`christmas-lights` is **parked** in `src/config/launchScope.ts`. Nothing here
ships before the service does, and nothing about it should appear on the site
until then. See the parked list and the note in that file.

### Most of the plumbing already exists

Built for `/photo-quote` in October 2026 and reusable as-is:

- `POST /api/photo-upload` — multipart, image-only allowlist, size and count
  caps, per-IP rate limiting in KV, honeypot.
- R2 storage under `quote-photos/`, unguessable keys, 90-day lifecycle rule.
- `GET /photos/<key>` — key-shape validation, private cache, noindex.
- Client-side downscale to 1600px before upload.
- The lead path: photo URLs ride into Zolato as `custom_fields`.

What is genuinely new is the **drawing layer** and the **estimate model**.

### What "AI powered" would and would not do

Worth being precise, because the useful version is smaller than it sounds.

The quote does **not** need AI. Once the customer has drawn the run, the length
is known in pixels, and a reference of known size in frame (a standard door, a
garage door, a brick course) converts that to feet. That is arithmetic, and it
is the same shape as `estimatorPricing.ts` already is: a transparent model, not
external data.

Where a model genuinely helps:

1. **Snapping the drawn line to the roofline**, so a shaky finger-drawn path
   becomes a clean gutter edge. This is the single biggest usability win.
2. **Proposing the runs automatically** from the photo, for the customer to
   accept or adjust. Faster, and it shows the product working.
3. **Scale estimation** from recognised fixed-size features, removing the need
   to ask the customer to measure anything.

A render of the house WITH the lights on would convert hard, but it is a
different and much larger build, and a render that flatters the result is a
promise about appearance. Treat it as separate.

### Constraints that already apply

- **It is a general quote, never a price.** Same contract as `/estimate`: a
  non-binding range, confirmed on site. The Terms page already covers this and
  the wording should match, not improvise.
- **No prices on the page itself**, per the standing site rule. The tool
  returns a range; the page does not advertise figures.
- **Photos of houses.** Everything in the privacy policy about `/photo-quote`
  applies: private serving route, 90-day deletion, disclosed retention.
- **Seasonal.** Useful roughly September to December. A tool that is dead eight
  months of the year should either be hidden out of season or framed as
  early-bird booking, which is also when the list-building value is highest.
- Permanent track systems and seasonal installs are different products with
  different economics. The model needs both, and the page needs to make the
  difference obvious.

### Rough order, when the service launches

1. Unpark `christmas-lights`, build the service page, confirm the pricing model
   in Zolato.
2. Static version first: upload photos, draw runs, pick options, submit. The
   quote arrives by reply rather than instantly. This proves the input is
   usable and gathers real drawings.
3. Add the instant range off a transparent model once those drawings show what
   people actually ask for.
4. Add snapping and auto-proposal last. They are polish on a flow that has to
   work without them.

---

## Email marketing and the Zolato loop — PLANNED, NOT BUILT

**The goal** (Richard, 2026-10-19): run as much as possible on Zolato, so that a
magnet opt-in, the file that follows, a seasonal reminder, and any later nurture
all live in one system with the loop closed there rather than split across tools.

Zolato's email-marketing and sending-domain features were described by their dev
as shipping "next week" as of 2026-10-19, i.e. **expected late October 2026**.
Unverified - treat the date as the vendor's, not a commitment.

### What already works

Capture. Both halves of it:

- A magnet opt-in posts to `/api/lead` and arrives in Zolato as
  `Lead Magnet: <Name>`, tagged `magnet:<slug>`.
- A seasonal signup uses the `reminder` magnet kind, sends nothing, and arrives
  as `Seasonal Reminder: <Name>`, tagged `reminder:<slug>`.

Those tags are the segments any future campaign would target. Nothing about them
needs to change when sending arrives.

### The blocker: this domain cannot currently send from anywhere but Zoho

Verified against live DNS on **2026-10-21**:

```
MX      mx.zoho.com / mx2 / mx3
SPF     v=spf1 include:zohomail.com ~all
DMARC   v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s
```

Read that carefully, because it is stricter than most setups and it is strict on
purpose:

- **SPF authorises Zoho and nothing else.**
- **`p=reject`** means a failing message is *rejected outright*, not filed as
  spam. There is no soft landing.
- **`adkim=s` / `aspf=s`** are **strict** alignment. Relaxed alignment would let
  a signature or envelope on `mail.monarchprowashidaho.com` count for the apex.
  Strict does not. The signing domain must be the apex **exactly**.

The usual way an ESP sends on your behalf - its own bounce domain, DKIM signed
as a subdomain - **fails strict alignment and therefore gets rejected.** So
pointing Zolato at `@monarchprowashidaho.com` without DNS work does not produce
mail in spam; it produces mail that does not arrive at all.

No sending subdomain exists yet either: `mail.`, `news.`, `email.` and `send.`
have no TXT records and no DMARC overrides.

**Two ways out, when the feature lands:**

| | What it means | Cost |
|---|---|---|
| **A. Authorise Zolato on the apex** | Add their SPF include, publish their DKIM selector, and confirm they can sign with `d=` the apex and use an apex Return-Path. If they cannot, relax `adkim`/`aspf` to `r`. | Relaxing alignment weakens the anti-spoofing posture that was set deliberately. |
| **B. Send marketing from a subdomain** | e.g. `news.monarchprowashidaho.com`, with its own SPF, DKIM and `_dmarc` record. Note `sp=reject` already applies reject to subdomains, so the subdomain needs correct records before anything is sent from it. | Keeps the apex locked down. Splits reputation, which is normal and arguably better: a bounced campaign cannot hurt transactional mail. |

**B is the safer default** and the one most ESPs expect. A is only worth it if
Zolato specifically requires apex sending.

> **Do not enable Cloudflare Email Routing on the apex.** Zoho holds MX; adding
> Cloudflare routing there would break inbound mail.

### The second blocker: consent scope

`CONSENT_TEXT` currently reads, in part:

> "…may contact you by phone, text message, and email **about your request**…"

That is **transactional** scope. It covers delivering a file someone asked for
and replying about a quote. A newsletter, a seasonal promotion or a nurture
sequence is **marketing**, which is arguably outside what the visitor agreed to.

US marketing email does not require prior opt-in the way SMS does - CAN-SPAM
needs accurate headers and a working unsubscribe, not consent. So this is not a
blocker in law. It is a blocker in *honesty*, and in what the Zolato record will
claim: if their campaign tool reads `consent.email = true` as "subscribed to
marketing", the stored consent text will not support that reading.

Also note **"Reply STOP to opt out" is an SMS mechanism.** Marketing email needs
a one-click unsubscribe header and a visible link. Zolato will presumably supply
both; confirm it rather than assume.

**If marketing sending is turned on, the honest fix is a separate opt-in** - a
distinct checkbox and a distinct consent string, versioned via `CONSENT_VERSION`
- rather than stretching the existing one. Everyone captured before that change
consented to the transactional wording and should be treated accordingly.

### The decision this forces: how magnet files get delivered

Today a magnet **hands the file over immediately** in the browser and never
emails it. That was deliberate: there was no working outbound email, and a
download someone receives in the same breath converts better than one they have
to go and find.

When Zolato email works there are three options, and they are not equivalent:

1. **Keep immediate hand-off, add email as a second copy.** Recommended.
   Conversion stays where it is, the visitor gets a durable copy, and email
   failure degrades to exactly today's behaviour instead of losing the file.
2. **Switch to email-only delivery.** Do not. It trades a working mechanism for
   a dependency on deliverability, on a domain that currently cannot send.
3. **Immediate hand-off only, as now.** Fine indefinitely. The email is a
   nice-to-have, not a fix.

### What actually changes in this repo

Less than it sounds:

- Option 1 above needs the magnet capture to tell Zolato *which file* to send -
  a custom field carrying the magnet slug or file URL. The slug already goes
  across as a tag, so this may need nothing at all.
- A separate marketing opt-in would add a checkbox and a second consent constant.
- Everything else - campaign design, scheduling, segments, unsubscribe - is
  Zolato configuration, not code.

The sequencing is: **DNS first, then consent, then any code.** Doing it in the
other order produces campaigns that get rejected at the SMTP conversation and a
consent record that does not match what was sent.

---

## Gotchas

- **`/api/lead` is `prerender = false`.** It is a server route; the site is
  `output: 'server'` on a Worker.
- **The contact page may not use this endpoint at all** - the Zolato embed posts
  directly. Do not assume every contact lead appears in the `[lead]` logs.
- **`PUBLIC_FORM_ADAPTER` defaults to `stub`**, which logs and delivers nothing.
  Production sets it to `webhook` with `PUBLIC_FORM_ENDPOINT=/api/lead` in
  `wrangler.jsonc`. A form that silently "succeeds" but never arrives is usually
  this.
- **Zolato merges by contact.** Testing repeatedly with one address builds a
  single lead with many notes, not many leads.
- **A magnet with no file renders nothing** when its kind is `download`. That is
  intentional, not a bug.
- **This domain cannot send marketing email yet.** SPF authorises Zoho only and
  DMARC is `p=reject` with strict alignment, so an unauthorised sender is
  rejected outright rather than junked. See the email-marketing section before
  pointing any ESP at it.
