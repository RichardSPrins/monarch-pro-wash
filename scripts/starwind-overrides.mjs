#!/usr/bin/env node
/**
 * Re-apply this project's local edits to vendored Starwind source.
 *
 * WHY THIS EXISTS
 * Starwind components are vendored into src/components/starwind/, and
 * `starwind update` / `starwind migrate` overwrite those files wholesale. Any
 * local fix is silently reverted — no error, no type failure, just a quiet
 * visual regression. That happened on 2026-12-22: the button `outline` and
 * `ghost` variants lost their explicit text colour during the Runtime
 * migration and nothing caught it.
 *
 * So every local edit is declared here instead of living only in the file.
 * Run this after any `starwind update`, `starwind add -o` or `starwind
 * migrate` — `npm run starwind:update` does both in one step.
 *
 * DESIGN
 * Three outcomes per edit, and the third is the point:
 *   applied  — the `find` text was there and has been replaced
 *   ok       — `replace` is already present, nothing to do (idempotent)
 *   MISSING  — neither found: upstream changed the line this override targets.
 *              Exits non-zero. Re-read the file, decide whether the override
 *              is still needed, and update or delete the entry below.
 *
 * It never edits blindly: an override whose anchor has drifted fails loudly
 * rather than applying somewhere it does not belong.
 *
 * ADDING AN OVERRIDE (for this site or any site built from this template)
 * Append an entry with a stable `id`, the `file`, a `why` that explains the
 * intent rather than the diff, and one or more `edits`. Keep `find` long
 * enough to be unique in the file. Then run `npm run starwind:verify`.
 *
 * Usage:
 *   node scripts/starwind-overrides.mjs            apply
 *   node scripts/starwind-overrides.mjs --check    verify only, write nothing
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Local edits to vendored Starwind source.
 *
 * Keep this list SHORT. A real customisation usually belongs in
 * src/components/elements/* (our own wrappers) or in theme.css, where no
 * update can touch it. Reach for an override only when the change has to live
 * inside Starwind's own source — typically because other Starwind components
 * import it, as pagination and alert-dialog both import ButtonVariants.
 */
const OVERRIDES = [
  {
    id: "button-outline-ghost-text-colour",
    file: "src/components/starwind/button/variants.ts",
    why:
      "Upstream's `outline` and `ghost` variants set no text colour, so both " +
      "inherit whatever the surrounding section happens to use. Inside an " +
      "inverse or primary themed section that resolves to near-white on a " +
      "white button face. Pinning text-foreground makes the variant readable " +
      "in every theme. Not fixable in our own wrapper: starwind's pagination " +
      "and alert-dialog call ButtonVariants.button directly.",
    edits: [
      {
        find: '      outline: "dark:border-input',
        replace: '      outline: "text-foreground dark:border-input',
      },
      {
        find: '      ghost: "hover:bg-muted',
        replace: '      ghost: "text-foreground hover:bg-muted',
      },
    ],
  },
];

const check = process.argv.includes("--check");
let failed = 0;
let changed = 0;

for (const ov of OVERRIDES) {
  const path = resolve(ROOT, ov.file);
  if (!existsSync(path)) {
    console.error(`✗ ${ov.id}: file not found — ${ov.file}`);
    failed++;
    continue;
  }

  let src = readFileSync(path, "utf8");
  let dirty = false;

  for (const [i, edit] of ov.edits.entries()) {
    const tag = `${ov.id}[${i}]`;
    if (src.includes(edit.replace)) {
      console.log(`  ok      ${tag}`);
      continue;
    }
    if (!src.includes(edit.find)) {
      console.error(
        `✗ MISSING ${tag}\n` +
          `    in ${ov.file}\n` +
          `    anchor not found: ${JSON.stringify(edit.find)}\n` +
          `    upstream has changed this line. Re-read the file and either ` +
          `update this override or remove it.`,
      );
      failed++;
      continue;
    }
    if (check) {
      console.error(`✗ not applied ${tag} (run without --check to fix)`);
      failed++;
      continue;
    }
    src = src.replaceAll(edit.find, edit.replace);
    dirty = true;
    changed++;
    console.log(`  applied ${tag}`);
  }

  if (dirty) writeFileSync(path, src);
}

const verb = check ? "verified" : "applied";
console.log(
  `\nstarwind-overrides: ${OVERRIDES.length} override(s) ${verb}, ` +
    `${changed} edit(s) written, ${failed} problem(s).`,
);
if (failed) {
  console.error(
    "\nOne or more overrides did not apply. The vendored Starwind source is " +
      "NOT in the state this project expects — check the output above before " +
      "shipping.",
  );
  process.exit(1);
}
