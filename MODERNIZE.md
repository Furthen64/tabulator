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
| `npm ci` vulnerability count differs from `npm audit` | `npm ci` reported 47 before the targeted Jest updates and 54 after; `npm audit` currently reports zero. Reproduce and reconcile before claiming the advisories are fixed. | dev deps |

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

- `parse5` / `jsdom` chain comes from `jest-environment-jsdom`; check for a non-breaking
  `jsdom` update first, otherwise accept as dev-only or bump when Jest makes the jump.
- Add `serve` as an explicit devDependency: `playwright.config.js` currently calls
  `npx serve test -p 3000` without declaring it.
- `unit-tests.yml` uses `npm install`; switch to `npm ci` for reproducible CI.
- Add `npm audit --omit=dev` to CI to assert the shipped package stays free of runtime
  advisories (there are no runtime dependencies today).
- `tsconfig.json` includes `src/js/**/*.js` with `checkJs: false`; either narrow `include`
  to `test/unit/**/*.ts` so `npm run typecheck` checks what it claims, or enable `checkJs`
  incrementally with JSDoc.
- `mise.toml` should track a supported Node version alongside CI.

## Deferred tasks from the issues log

Keep these as separate changes. Do not combine them into a single dependency upgrade.

1. **Reconcile npm vulnerability reporting.** Run `npm ci` and `npm audit --json` from a
   clean install using the same registry and record both outputs. Find why install reports
   54 vulnerabilities while `npm audit` reports zero. Update the advisory count above only
   after the discrepancy is explained.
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
4. **Review the remaining dev-only advisories.** Once task 1 produces a consistent audit
   report, group findings by dependency chain and address them with focused upgrades.
   Keep runtime audit status separate from dev-toolchain findings.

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
