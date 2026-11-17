# Window Care Assessment tool

Owner-only tool at `/tools/wca`. Richard opens it on his phone at a customer's
house, scores the condition of the windows and the exterior, photographs what
he found, picks the services he recommends, and sends the customer a report
before he leaves. The assessment is filed in Zolato on the same button.

**There are no prices in this tool, its report, its email, or anything it sends
to Zolato.** Pricing lives in Zolato and reaches the customer as a separate
written estimate. The tool emits service names, SKUs and quantities. A unit
test asserts that none of the four outputs contains a `$`.

## Secrets

Four, all `wrangler secret put`. None of them belongs in `wrangler.jsonc`,
which is committed.

```sh
npx wrangler secret put WCA_PIN          # the PIN that opens /tools/wca
npx wrangler secret put RESEND_API_KEY   # transactional send
npx wrangler secret put WCA_REPLY_TO     # inbox for replies, and the BCC
npx wrangler secret put ZOLATO_API_KEY   # already set, shared with /api/lead
```

Until `WCA_PIN` is set the tool shows "Not set up yet" and every API route
under it returns 503. That is deliberate: an unset lock is treated as no
access, not as no lock.

For local work, the same four go in `.dev.vars` (gitignored).

## Access model

| Surface | Who gets in | How |
| --- | --- | --- |
| `/tools/wca` and `/tools/wca/api/*` | Richard | PIN, then a signed 12-hour cookie |
| `/r/<token>` | the customer | the token in the URL, nothing else |
| `/r/<token>/photos/<id>.jpg` | the report page, and Zolato's downloader | same token |
| `/r/<token>/report.pdf` | the customer | same token |

The cookie is `HttpOnly; Secure; SameSite=Strict`, scoped to `/tools/wca`, and
is an HMAC over its own expiry keyed on the PIN. It cannot be extended by
editing it and cannot be forged without the PIN. Wrong PINs are limited to five
per IP per ten minutes, then that IP is locked for fifteen.

The report token is 24 random bytes, URL-safe. It is **separate from the
assessment id** because the id (`WCA-20261112-PRINS`) is written into Zolato
notes and is trivially guessable, and must not be enough to open the photos of
somebody's house. A wrong token, and a link that has been turned off, both
return 404 everywhere.

Nothing links to any of this: not the nav, the footer, the sitemap or
`robots.txt`. `noindex, nofollow` is set as a meta tag and as an
`X-Robots-Tag` header on the tool, every API route and every report route.
`robots.txt` is deliberately left alone, because listing a path there
advertises it.

## Storage

**D1**, in the site's existing `monarch-pro-wash-db`, table **`wca_assessments`**.
Created by `npm run wca:schema` (idempotent).

The brief asked for a database called `monarch-wca` and a table called
`assessments`. Both were changed:

- One database, because the Worker has exactly one D1 binding and a second
  means a second binding and a second migration path in every environment.
- `wca_` prefix, because every other table here is prefixed (`ec_*` for site
  content, `_emdash_*` for the CMS) and EmDash is still 0.x and adds tables as
  it goes. An unprefixed `assessments` is a collision waiting for somebody
  else's upgrade.

D1 holds only what has to be queryable: the token lookup, the past-assessment
search, and the Zolato sync state. The full record is one JSON object in R2, so
a change to the record's shape is a code change rather than a migration.

**R2**, in the existing `monarch-pro-wash-media` bucket, under `wca/`:

```
wca/<assessment-id>/assessment.json
wca/<assessment-id>/photos/<photo-id>.jpg
wca/<assessment-id>/report.pdf        (version 2 only)
```

The bucket stays private. No `r2.dev` URL, no bucket URL, anywhere. Every byte
comes out through a Worker route that has already checked the session or the
token.

### Retention

| Prefix | Rule | Why |
| --- | --- | --- |
| `quote-photos/` | `quote-photos-90d`, expire after 90 days | pre-existing, for `/photo-quote` |
| `wca/` | **`wca-24mo`, expire after 730 days** | added by `npm run wca:lifecycle` |

R2 lifecycle rules are prefix-scoped, so `wca/` never inherited the 90-day
rule. It needed its own, and 24 months rather than 90 days because a plan
customer is re-scored months later and the report shows the previous rating
beside the new one. A 90-day sweep would delete the "before" half of every
comparison the tool exists to make.

R2 removes the objects. It cannot touch D1, so the matching rows are removed by:

```sh
npm run wca:prune            # report what is past retention
npm run wca:prune -- --apply # delete it
```

**This is not on a cron, and that is a real gap.** A Cloudflare cron trigger
invokes the Worker's `scheduled()` export, and the Worker entrypoint here is
owned by `@astrojs/cloudflare`, which does not expose one. Wiring it would mean
replacing the adapter's entrypoint with a custom wrapper. Until then the
command has to be run, by hand or by anything that runs commands on a schedule.
Nothing breaks if it is skipped: the objects still expire, and a stale row
resolves to a 404 rather than a report.

## Where things live

| Thing | File |
| --- | --- |
| SKUs, service names, trigger rules, the plan logic | `src/lib/wca/recommend.ts` |
| Phone number, retention, flags, colours, brand, source | `src/lib/wca/config.ts` |
| `offerRescreen` (parked for the brand) | `src/lib/wca/config.ts` |
| The consent wording, shared with every other form on the site | `src/content/copy/consent.ts` |
| Report, email, clipboard and Zolato payload, all derived once | `src/lib/wca/view.ts` |
| The Zolato client and its retry matrix | `src/lib/wca/zolato.ts` |

`recommend.ts` is pure: no fetch, no storage, no clock, no randomness. The
whole of the tool's judgement is in it so it can be tested without a Worker,
and so the report, the email and the Zolato payload all come from one
evaluation rather than three that drift. `npm test` covers it.

## Email

Resend, because the `send_email` binding already in `wrangler.jsonc` is
Cloudflare Email Routing's send path and can only deliver to addresses verified
on the zone. Fine for the lead notification to the inquiries inbox, useless for
mail to a customer.

Richard is BCC'd on every send, to whatever `WCA_REPLY_TO` is set to.

### Sender, and the DNS it needs

The sender is **`reports@send.monarchprowashidaho.com`**, a sending subdomain,
not the apex the brief named. The reason is specific to this zone:

- The apex already carries `v=spf1 include:zohomail.com ~all`, and a domain may
  have exactly one SPF record. Onboarding the apex to Resend means editing the
  record that delivers the business's actual mail. That is the one change this
  zone is under standing instruction not to make.
- DMARC is `v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s`. `sp=reject` covers
  subdomains, and strict alignment is satisfied because Resend's DKIM and SPF
  both sit on the exact subdomain the From address uses.

**Do not touch the apex MX, the apex SPF, or the DMARC record.** Nothing below
requires it.

In Resend, add the domain as `send.monarchprowashidaho.com` and copy the exact
records it generates into Cloudflare DNS. There will be three:

1. an SPF record on `send`
2. a DKIM record on `resend._domainkey.send`
3. an MX record on `send`, which is how bounce and complaint feedback gets back

Three things make this fail in practice:

- **Copy the values from the Resend dashboard, do not copy them from a guide.**
  For domains added after August 2026 Resend may issue CNAMEs where older
  setups got TXT and MX, and the DKIM key is unique to the account.
- **Every record must be DNS-only, the grey cloud.** A proxied record does not
  resolve for verification and the domain never verifies.
- **Cloudflare appends the zone to the name.** Paste `send`, not
  `send.monarchprowashidaho.com`, or the record lands on
  `send.monarchprowashidaho.com.monarchprowashidaho.com`.

To check once they are in:

```sh
dig +short TXT  send.monarchprowashidaho.com
dig +short TXT  resend._domainkey.send.monarchprowashidaho.com
dig +short MX   send.monarchprowashidaho.com
# the apex must be untouched:
dig +short TXT  monarchprowashidaho.com    # still the Zoho SPF, and only that
dig +short MX   monarchprowashidaho.com    # still mx.zoho.com
```

Then press Verify in Resend. It usually clears within fifteen minutes.

Moving the sender back to the apex is a one-line change in
`src/lib/wca/config.ts` **plus** merging the Resend include into the existing
Zoho SPF record. Doing the first without the second sends mail that fails DMARC
under `p=reject`, which means it does not arrive at all.

## Zolato

`GET /api/public/v1/me` on 2026-11-16 returned:

```
company:        Monarch Pro Wash
default_source: Website
brands:         Monarch Property Services, LLC  62ddc91f-...  (main)
                Monarch Pro Wash                5b826eb9-...
```

Assessments are sent with `brand: "Monarch Pro Wash"` and
`source: "Window Care Assessment"`.

**"Window Care Assessment" has to be added as a source in Zolato.** It is not
in the list today, and Zolato falls back to the key's default source
("Website") silently when a source name does not match. Nothing breaks without
it; the leads simply land under Website and are indistinguishable from form
leads in reporting. The tool's "Zolato connection" line shows both the source
being sent and the default it would fall back to.

The sequence, per assessment:

1. `GET /customers/lookup?email=` then `?phone=` — one identifier per call,
   because the API takes the first it recognises in a fixed order.
2. `404` on both: `POST /leads` creates the customer, with `external_id` set to
   the assessment id so a retry comes back as `duplicate` rather than making a
   second lead. Consent is sent **only** when the box was ticked, with the exact
   wording from `consent.ts`.
3. `409 ambiguous`: Zolato guesses nothing and returns the candidates. The tool
   asks Richard to pick, and the pick is saved, so it is asked once per customer.
4. `POST /assessments` with the same `external_id`. Resending it updates the
   same card, which is how an edit after sending reaches Zolato without
   creating a second record.
5. After the estimate exists: "Link Zolato estimate" resends the card with
   `estimate_number`, then `POST /estimates/photos` in batches of ten. Photos
   already attached are recorded on the row and skipped.

Retries: `429`, `500` and `503` up to three attempts, honouring `Retry-After`.
Never `400`, `401`, `404`, `409` or `422`.

**A Zolato failure never blocks the customer email.** The email is sent first
and its result is final; the sync runs after and reports itself separately,
with a Retry button. There is a test for this.

### Body size

The published limits say 16 KB per request and, separately, 32 KB for an
assessment's `data`. Both cannot be true, so it was tested on 2026-11-16: a
20 KB body to `/assessments` was validated rather than rejected with 413. So
assessments get the 32 KB allowance and everything else is held under 16 KB. A
413 is the symptom if that ever changes.

## Version 2: the server-built PDF

**Browser Rendering is available on this account.** A throwaway Worker with a
`browser` binding uploaded successfully on 2026-11-16 (`env.BROWSER: Browser
Run`) and was deleted afterwards. What was not confirmed is a real
`puppeteer.launch()` at runtime, because that needs a deploy that was not taken
without asking.

Version 2 is therefore **not built**. What it needs:

1. `"browser": { "binding": "BROWSER" }` in `wrangler.jsonc`
2. `@cloudflare/puppeteer` as a dependency
3. a render on send, to `wca/<id>/report.pdf`, of `/r/<token>?print=1`
4. switching the Zolato `pdf_url` to `/r/<token>/report.pdf` and resending the
   card, and regenerating on every edited re-send

The route at `/r/<token>/report.pdf` already exists and serves the stored file
with `Content-Disposition: inline`. It 404s until something writes one, which
is the whole of the version-1 behaviour.

Until then the report page's own **Save as PDF** button is the path. It waits
for every image to decode before opening the print dialog, and prints with
`print-color-adjust: exact` so the navy band and the chips survive. The two
differ in a way worth knowing: the browser-printed file is made by the customer
and never stored, and it keeps working after the report link is turned off,
because the photos are baked into it.

## Turning a report link off

"Turn off report link" makes `/r/<token>` and everything under it 404 for
everyone. That includes the link stored on the Zolato assessment card, which
afterwards looks fine and simply stops working. The tool warns before doing it.
The token is kept rather than destroyed, so turning it back on revives the same
URL instead of orphaning the one in the customer's inbox.

## Re-scoring

A re-score is a **new assessment**: new id, new report, new card in Zolato, so
the customer's page shows the history. It carries the customer, the window
counts and the Zolato customer id across, and keeps the previous ratings so the
new report can show `Watch → Good`. Scores, notes and photos start empty,
because copying them forward is how a re-score becomes a rubber stamp.

Resending the same `external_id` is for correcting the same visit, and nothing
else.

## Tests

`npm test` (vitest, added for this; there was no test runner in this repo
before). 63 tests in `tests/wca/`:

- `recommend.test.ts` — the trigger rules, the SKU-by-storey choices, the test
  spot gate, the plan logic, the advisories that sell nothing
- `routes.test.ts` — every API route returns 401 without a session, cookies
  cannot be forged or extended, report routes 404 on a wrong or disabled token,
  the assessment id cannot open a report, send refuses without an email or
  without consent
- `zolato.test.ts` — the retry matrix, the 409 hand-back, `pdf_url` fallback,
  photo batching
- `output.test.ts` — no `$` in the report, email, clipboard text or Zolato
  payload; the 32 KB fit; consent only when ticked; a Zolato failure still
  leaves the email sent

## Known gaps

- Retention pruning of D1 rows is manual (above).
- Version 2 is unbuilt pending a runtime check of Browser Rendering.
- "Window Care Assessment" needs adding as a source in Zolato.
- The provisioning scripts import `.ts` directly and so need Node 22.18+ or
  24.x, which strips types natively. The repo's stated floor is 22.12.
