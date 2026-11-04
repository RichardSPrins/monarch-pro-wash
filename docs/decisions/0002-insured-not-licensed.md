# ADR 0002 — Say "fully insured", never "licensed"

- **Status:** Accepted
- **Date:** 2026-11-03
- **Supersedes:** the 2026-10-18 direction implemented by `scripts/pages/normalize-licensed.mjs`.

## Context

This claim has now flipped twice, in opposite directions, inside three weeks:

| Date | Direction | Mechanism |
| --- | --- | --- |
| 2026-10-08 | Insured only, no licence claim | original copy |
| 2026-10-18 | "Licensed & Insured" everywhere | `scripts/pages/normalize-licensed.mjs` |
| 2026-11-03 | Insured only, "fully insured" | `scripts/pages/deprecate-licensed.mjs` |

Each flip touched 52 published pages, a FAQ, and seven code files. The cost is not the edit, it
is that the next person to mine the copy vault, or to read a stale comment, reintroduces whichever
version they find first. So the reasoning is recorded here rather than left in a commit message.

The October change was made on the basis that the licence was being obtained and the copy should
not need revisiting later. That premise was wrong, not because the paperwork fell through, but
because the licence does not exist to obtain for this line of work.

## Decision

**"Fully insured" is the only permitted form. No surface claims a licence.**

Idaho's contractor registration covers **construction, remodeling and improvement** work.
Exterior cleaning does not fall under it at **any** job value, including above the $2,000
threshold that the registration requirement is usually quoted with. There is therefore no licence
for this business to hold for this work.

That reframes the claim. "Licensed" was previously treated as a slightly-early truth that would
become accurate once the paperwork cleared. It is not: it is a **credential that does not exist**
for exterior cleaning. Advertising it is a false credential, which sits in the same category as
the BBB, PWNA and UAMCC badges this site already refuses to display, and in the same category as
the fabricated-testimonial problem flagged in the copy-rewrite plan. The site's standing rule is
that no badge or credential is shown unless it has been earned.

The honest claim is strong on its own. Insurance is the thing a customer actually cares about
when a stranger puts a pressure washer against their siding, and the site can still offer proof
of it on request.

## Consequences

- `scripts/pages/normalize-licensed.mjs` is **historical**. Do not run it. It is kept only so the
  October pass remains auditable.
- The TRUE CLAIMS block in `src/content/copy/shared.ts` carries the rule, because that file is the
  shared source for the blocks that appear on 49 pages, and it is the first place copy work looks.
- Code-resident instances live in `src/content/copy/shared.ts`,
  `src/components/sections/trust-bar/TrustBarBadges.astro`,
  `src/components/elements/CtaSpotlight.astro`, `src/pages/estimate.astro`,
  `src/pages/property-services.astro`, `src/pages/llms.txt.ts` and
  `src/pages/[area]/[service].astro`. The generic component docstrings in
  `src/components/sections/certifications/*` and `.../about/CredentialsStrip.astro` describe what
  those starter components are *for* and are not Monarch claims, so they are left alone.
- `src/pages/components.astro` is the design-system gallery. Its badge sits beside `★ Rating` and
  `Since YYYY` placeholders and is not a claim about this business.
- The FAQ keeps the slug `licensed-and-insured`. It is not a URL, it appears in
  `.emdash/seed.json`, and renaming it buys nothing. Its question already reads "Are you insured?".
- **The copy vault still says "Licensed & Insured" in 8+ places.** It is Richard's second brain,
  outside this repo, so it is not edited from here. Anything mined from it must be filtered. This
  is the live re-infection risk and the reason this ADR exists.

## Verification

`grep -ri licens` over `src/` and the built output should return only the generic component
docstrings and the gallery page listed above. `scripts/pages/deprecate-licensed.mjs` ends with a
zero-residue check over `ec_pages`, `ec_faqs`, `ec_services` and `ec_service_categories` and exits
non-zero if any row still matches.
