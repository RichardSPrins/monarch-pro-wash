# Starwind UI

UI primitives are **vendored** into `src/components/starwind/` — the CLI copies
source into the repo rather than installing a component library. All **56**
components are installed, not just the ones this site uses, because this repo is
also the base for other sites: a new build should find the full set present
rather than have to discover what exists.

Carrying all of them is close to free at runtime. An Astro component that is
never imported is never rendered, and a `<script>` inside one only ships when
the component renders — so unused components contribute no HTML, CSS or client
JS. Pulling the 11 unused ones in grew the Worker bundle by **68 KB** (12,136 →
12,204 KB), which is the shared `@starwind-ui/astro` runtime, not the
components. The real cost of the full set is review churn: every `starwind
update` touches 56 components instead of the ~25 a given site imports.

## The Runtime setup

As of 2026-12-22 this project is on Starwind's **Runtime** architecture (CLI
3.7.0, registry 2.2.0, `@starwind-ui/astro` ^1.6.0). Two things follow from that
and both matter when reading a component:

- Behaviour lives in `@starwind-ui/astro`, imported as a primitive —
  `import ButtonPrimitive from "@starwind-ui/astro/button"`. It is a real
  runtime dependency and is bundled into the Worker.
- Each component's `tv()` block lives in a sibling **`variants.ts`**, not in the
  `.astro` file. Style changes go there.

`starwind.config.json` is v2 (`"version": 2`, `"framework": "astro"`,
`registry.source: "bundled"`). Do not hand-edit it; the CLI owns it.

## Updating

```sh
npm run starwind:update    # update --all, then re-apply local overrides
npm run starwind:add       # interactive add, then re-apply local overrides
npm run starwind:verify    # assert overrides are intact; also runs in `validate`
```

Always use these rather than calling `starwind` directly. The CLI version is
pinned in the scripts so a fresh clone of this template updates against a known
registry instead of whatever is newest that day.

## Local overrides — the part that bites

`starwind update` **overwrites vendored files wholesale**. A local fix is
reverted silently: no error, no type failure, nothing a test catches. It
happened during the Runtime migration — the button `outline` and `ghost`
variants lost their explicit text colour and only a before/after diff caught it.

So every local edit to vendored source is declared in
[`scripts/starwind-overrides.mjs`](../scripts/starwind-overrides.mjs) and
re-applied after each update. Each edit resolves one of three ways:

| Outcome | Meaning |
| --- | --- |
| `ok` | already present — idempotent, safe to re-run |
| `applied` | the anchor was found and replaced |
| `MISSING` | **neither found.** Upstream changed the targeted line. Exits 1. |

That third case is the whole design. An override whose anchor has drifted fails
loudly instead of applying somewhere it does not belong, so an upstream rewrite
can never quietly drop a fix.

**Prefer not to need one.** A customisation usually belongs in
`src/components/elements/*` (our own wrappers) or in `theme.css`, where no
update can reach it. Override vendored source only when the change has to live
there — typically because other Starwind components import it. The current
button override is exactly that case: `pagination` and `alert-dialog` both call
`ButtonVariants.button` directly, so wrapping it would miss them.

To add one, append an entry to `OVERRIDES` with a stable `id`, the `file`, a
`why` explaining the intent rather than the diff, and `edits` whose `find`
strings are long enough to be unique. Then run `npm run starwind:verify`.

## Notes from the 2026-12-22 migration

- Every component was behind, 27 by a major version. The migration updated all
  45 in one pass, then the remaining 11 were added.
- Nothing in the project imports a Starwind barrel's **default** export, which
  is what made this safe: the new barrels changed their default from the
  component to a `*Parts` object, so `import Button from ".../button"` would now
  yield `{ Root: Button }`. All imports here are named.
- `button`'s `variant` and `size` names are unchanged, so its 17 call sites
  needed no edits.
- Mostly-cosmetic upstream changes worth knowing: `border-b last:border-b-0` →
  `not-last:border-b`, `text-left` → `text-start`, and the select separator
  moved from `bg-muted` to `bg-border`.
- One real structural change: **card spacing** moved from direct `gap-4 py-4`
  utilities to a `--card-spacing` CSS variable. Worth a look if card padding
  ever seems off.
- `starwind add chart` appended `--chart-1`…`--chart-5` tokens to
  `src/styles/starwind.css`. Additive only; `theme.css` defines no `--chart-*`,
  so nothing collided.
