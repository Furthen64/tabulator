# Modernization Plan

Goal: bring Tabulator's build and dev toolchain up to date while keeping the shipped
library (`dist/` JS + CSS, public API, UMD/ESM entry points) stable and dependency-free.
There are no runtime `dependencies` in `package.json`; every deprecated or vulnerable
package in this repo lives in `devDependencies` and its transitive tree.

## Guiding principles

- Keep `dist/` byte-compatible in behaviour: same 12 CSS themes x 2 (normal/min), same
  `tabulator.js`, `tabulator.min.js`, `tabulator_esm*.js`/`.mjs` outputs.
- Modernize in small, independently mergeable steps; run the full check gate after each.
- Fix the root cause (unmaintained plugins, stale lockfile) rather than suppressing warnings.
- Gates for every step: `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test:unit`,
  `npm run build`, `npm run test:e2e`. The root `build.ps1` runs the first five checks.

## Where the current problems come from

| Symptom | Root cause | Layer |
| --- | --- | --- |
| Legacy Sass API deprecation (resolved) | `rollup-plugin-postcss@4.0.2` used `sass.render()`; scss is now compiled with the modern Sass API in `build/CSSPlugin.mjs` | build/CSS |
| `postcss` high-severity advisories with "No fix available" | `postcss-prettify@0.3.4` (2016) pinned its own old `postcss` | build/CSS (resolved in Phase 1) |
| `css-what` / `domutils` / `svgo` advisories | `rollup-plugin-postcss` -> `cssnano@5` -> `postcss-svgo@5` -> `svgo@2` | build/CSS (resolved in Phase 1) |
| Stale `browserslist` / `baseline-browser-mapping` data | Old `package-lock.json` (refreshed in the current working copy) | lockfile |
| `"inflight@1.0.6 ... leaks memory"` | Previously `babel-jest` -> `babel-plugin-istanbul` -> `test-exclude@6` -> `glob@7` -> `inflight`; removed by the Jest 30.5.2 update | dev/test |
| `stable`, `whatwg-encoding`, `glob@10` / `glob@13` deprecations | `stable` from cssnano 5 / svgo 2 (both gone in Phase 1); `whatwg-encoding` from jsdom 26; `glob` from Jest and test-exclude | dev/test |
| 3x `no-unused-vars` on `catch(e)` | ESLint 9 defaults `caughtErrors: "all"` | lint config |
| `npm ci` vulnerability count differs from `npm audit` | Resolved (see deferred task 1): both commands now report the same tree; the old discrepancy predated the Phase 2 upgrades. Remaining findings are all dev-only (`npm audit --omit=dev` is clean) and sit in the Jest/jsdom chains documented below. | dev deps |

`package.json` uses caret ranges (e.g. `"jest": "^30.4.2"`) and `package-lock.json` pins
the resolved tree; `npm ci` installs strictly from the lockfile. `mise.toml` pins
`node = "24"` / `npm = "latest"`, which the GitHub Actions workflows use via
`jdx/mise-action@v5`. Bumping `package.json` alone does not fix most warnings above,
because the offending code is inside unmaintained transitive plugins.

## Phase 0 - Immediate wins (no major bumps, one PR)

Completed in the current working copy: modern Sass loader (`build/Bundler.mjs`), explicit
ESLint caught-error handling (`eslint.config.mjs`), root `build.ps1`, refreshed
`caniuse-lite` / `baseline-browser-mapping`, and the Jest 30.5.2 / babel-jest 30.5.2
upgrade. `npm ls inflight` is empty and the build no longer prints the Sass or Browserslist
warnings. The remaining deprecation and audit items are tracked below.

- Keep the modern Sass loader and explicit ESLint caught-error setting covered by the local
  build gate. The Sass and Browserslist warnings were absent in the latest build.

## Phase 1 - Replace the CSS pipeline (biggest piece, highest value)

Completed in the current working copy: `build/CSSPlugin.mjs` replaces
`rollup-plugin-postcss` and `postcss-prettify`; `cssnano@7` is used only for
minified outputs.

- Each `src/scss/**/tabulator*.scss` entry is compiled with the modern Sass API
  (`sass.compile`, `style: 'expanded'`, `sourceMap: true`).
- Files pulled in via `@use`/`@import` (`result.loadedUrls`) are registered with
  `addWatchFile` so watch builds stay accurate.
- Minification (only for the `.min.css` outputs) runs through PostCSS 8 with
  `cssnano@7`; `postcss-prettify` is dropped, so the non-minified `.css` files
  are no longer prettified (same rules and declarations, different whitespace).
- The `dist/css` filenames are unchanged; each css is followed by a
  `<name>.css.map`, and the css keeps a `/*# sourceMappingURL=... */` comment.
- Diffed all 13 css + min.css outputs and maps against the pre-change
  baseline: every rule and declaration matches (one `hsla(...,95%,.5)` vs
  `hsla(...,95.3%,.5)` precision difference in `tabulator_modern.min.css`).

## Phase 2 - Ordered major dev-dependency upgrades

Completed in the current working copy (each step tested before moving to the next):

1. **Test stack (partially complete):** `jest@30.5.2` / `babel-jest@30.5.2` (from Phase 0);
   `npm run test:unit` passes (56 suites / 576 tests).
2. **Bundler stack:** `rollup@5.2.1`, `@rollup/plugin-node-resolve@16.1.0`,
   `@rollup/plugin-terser@1.1.0`, `rollup-plugin-license@3.8.0`.
3. **ESLint 10:** `eslint.config.js` is now `eslint.config.mjs` (ESM), using
   `defineConfig`/`globalIgnores` from `eslint/config`; all rule overrides and the
   `dist`/`examples` ignores are preserved; `eslint-plugin-only-warn` removed.
4. **Babel 8:** `@babel/core@8.1.9`, `@babel/preset-env@8.1.5`,
   `@babel/preset-typescript@8.1.8`; `babel.config.js` now references
   `@babel/preset-env` instead of the legacy `@babel/env` preset name.
5. **Types/tooling:** `typescript@7.1.2`, `@types/node@26.6.12`, `@types/jest@30`,
   `globby@17` (ESM-only; `build/rollup.mjs` is already ESM), `@playwright/test@1.66.1`,
   `fs-extra@11.4.1`.

## Phase 3 - Remaining advisories and hygiene

Completed in the current working copy:

- Added `serve@^14.2.8` as an explicit devDependency; `playwright.config.js`'s
  `npx serve test -p 3000` now resolves to the local binary instead of fetching it.
- `.github/workflows/unit-tests.yml` switched from `npm install` to `npm ci`.
- Added an `npm audit --omit=dev` step to `.github/workflows/lint-and-test.yml` to assert
  the shipped package stays free of runtime advisories (currently reports zero).
- Narrowed `tsconfig.json` `include` to `test/unit/**/*.ts`, dropping the inert
  `src/js/**/*.js` entry (`checkJs: false` meant it was never actually checked), so
  `npm run typecheck` checks what it claims. The e2e `.spec.ts` files were left out:
  including them surfaces pre-existing `window["table"]` index-signature errors that are
  out of scope here.
- `mise.toml` already tracks Node via `jdx/mise-action@v5`, which every workflow uses, so
  CI and the pin stay aligned; no separate change needed.

Still open / blocked upstream:

- `parse5` / `jsdom` chain comes from `jest-environment-jsdom` (pins `jsdom@^26`); bump
  when Jest moves to a jsdom release that uses `@exodus/bytes` (see deferred task 3).

## Deferred tasks from the issues log

Keep these as separate changes. Do not combine them into a single dependency upgrade.

1. **Reconcile npm vulnerability reporting.** Done. On the current tree `npm ci` and
   `npm audit` agree exactly (both reported 40 dev-only vulnerabilities before the Phase 3
   fixes; `npm audit --omit=dev` reports zero both times). The historical "install says 54,
   audit says zero" numbers were captured at different points during the Phase 2 upgrades
   against changing registry advisory data and are not reproducible on any single lockfile
   state; there is no ongoing discrepancy to explain.
2. **Resolve remaining glob deprecation notices.** Trace `glob@10` through `test-exclude@7`
   and `glob@13` through Jest. Check compatible upstream releases before considering
   overrides; avoid forcing an unsupported major into either dependency.
   Finding: `glob@10` comes from `test-exclude@7` (latest `test-exclude@8` still requires
   `glob@13`) and `glob@13` comes from Jest 30 itself (latest Jest is 30.5.2). No
   compatible upstream release exists, so these remain dev-only deprecation notices.
3. **Resolve the jsdom encoding warning.** Trace `whatwg-encoding` through
   `jest-environment-jsdom` / jsdom. Upgrade when the Jest environment supports a jsdom
   release that uses `@exodus/bytes`, then run the unit suite.
   Finding: latest `jest-environment-jsdom` (30.5.2) still pins `jsdom@^26`; `jsdom@31`
   uses `@exodus/bytes` but no Jest release depends on it yet.
4. **Review the remaining dev-only advisories.** Done for the current tree. With task 1
   resolved, `npm audit fix` (non-breaking only) cleared the lodash (`_.template` code
   injection), moment (path traversal), cross-spawn (Windows argument injection), vue /
   @vue/server-renderer (XSS), ws, source-map-js, js-yaml and picomatch advisories by
   moving to patched releases inside existing semver ranges (lodash 4.18.1, moment 2.31.0,
   cross-spawn 7.1.2, vue 3.5.48, ws 8.23.4, source-map-js 1.3.0, js-yaml 3.15.3). The
   full gate (lint, typecheck, unit, build, e2e) passed afterwards.

   Remaining 29 findings, grouped by chain — all dev-only, none shipped:

   - **Jest/babel chain** (jest, @jest/*, babel-jest, babel-plugin-istanbul, test-exclude,
     glob@10/13, minimatch): blocked upstream on Jest 30's pinned glob/test-exclude
     versions (see task 2). No fixed release satisfies the current ranges.
   - **jsdom chain** (jsdom, parse5, @types/jsdom via jest-environment-jsdom): blocked
     until Jest moves off jsdom 26 (see task 3).
   - **cssnano/svgo chain** (cssnano-preset-default, postcss-svgo, svgo, css-select,
     css-what, domutils): `cssnano@10` would remove this entire chain (it dropped
     preset-default/svgo), but it was evaluated and **rejected**: its minified output is
     not equivalent to cssnano@7's. It merges rules across different selectors (changing
     which declarations apply where), rewrites selector lists into `:is()` and longhands
     into `inset`/shorthands — raising the browser-support floor (Safari 14.1+/Chrome
     88+) for shipped CSS — and failed the Phase 1 semantic-equality comparison on 12 of
     24 minified themes. The advisories in this chain are build-time parser DoS issues
     with no runtime impact; revisit if cssnano@10 gains an output-compatibility mode or
     cssnano@7 ships fixes.

   Runtime audit status stays separate and clean: `npm audit --omit=dev` reports zero
   (enforced in CI by `.github/workflows/lint-and-test.yml`).

The former deferred tasks for replacing the CSS build plugin, preserving CSS outputs
during the migration, and replacing the minifier / removing the obsolete CSS packages
are done as part of Phase 1.

## Definition of done

- `npm ci` and `npm ci --dry-run` succeed with no `inflight`, `stable`, or `glob@7` notices.
- `npm run build` emits zero warnings (no `legacy-js-api`, no browserslist/baseline notices).
- `npm ls inflight` is empty; `npm audit --omit=dev` is clean; known remaining dev-only
  advisories are documented with their upgrade blocker.
- `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run build`, and
  `npm run test:e2e` all pass, and `dist/` filenames/behaviour match the baseline.
