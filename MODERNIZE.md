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
| Legacy Sass API deprecation (resolved) | `rollup-plugin-postcss@4.0.2` used `sass.render()`; `build/Bundler.mjs` now supplies a modern loader | build/CSS |
| `postcss` high-severity advisories with "No fix available" | `postcss-prettify@0.3.4` (2016) pins its own old `postcss` | build/CSS |
| `css-what` / `domutils` / `svgo` advisories | `rollup-plugin-postcss` -> `cssnano@5` -> `postcss-svgo@5` -> `svgo@2` | build/CSS |
| Stale `browserslist` / `baseline-browser-mapping` data | Old `package-lock.json` (refreshed in the current working copy) | lockfile |
| `"inflight@1.0.6 ... leaks memory"` | Previously `babel-jest` -> `babel-plugin-istanbul` -> `test-exclude@6` -> `glob@7` -> `inflight`; removed by the Jest 30.5.2 update | dev/test |
| `stable`, `whatwg-encoding`, `glob@10` / `glob@13` deprecations | `stable` from cssnano 5 / svgo 2; `whatwg-encoding` from jsdom 26; `glob` from Jest and test-exclude | dev/test |
| 3x `no-unused-vars` on `catch(e)` | ESLint 9 defaults `caughtErrors: "all"` | lint config |
| `npm ci` vulnerability count differs from `npm audit` | `npm ci` reported 47 before the targeted Jest updates and 54 after; `npm audit` currently reports zero. Reproduce and reconcile before claiming the advisories are fixed. | dev deps |

`package.json` uses caret ranges (e.g. `"jest": "^30.4.2"`) and `package-lock.json` pins
the resolved tree; `npm ci` installs strictly from the lockfile. `mise.toml` pins
`node = "24"` / `npm = "latest"`, which the GitHub Actions workflows use via
`jdx/mise-action@v5`. Bumping `package.json` alone does not fix most warnings above,
because the offending code is inside unmaintained transitive plugins.

## Phase 0 - Immediate wins (no major bumps, one PR)

Completed in the current working copy: modern Sass loader (`build/Bundler.mjs`), explicit
ESLint caught-error handling (`eslint.config.js`), root `build.ps1`, refreshed
`caniuse-lite` / `baseline-browser-mapping`, and the Jest 30.5.2 / babel-jest 30.5.2
upgrade. `npm ls inflight` is empty and the build no longer prints the Sass or Browserslist
warnings. The remaining deprecation and audit items are tracked below.

- Keep the modern Sass loader and explicit ESLint caught-error setting covered by the local
  build gate. The Sass and Browserslist warnings were absent in the latest build.

## Phase 1 - Replace the CSS pipeline (biggest piece, highest value)

`rollup-plugin-postcss` and `postcss-prettify` are effectively unmaintained and are the
source of the CSS deprecation, the unfixable `postcss` advisory, and the `svgo@2` chain.
Replace both with a small, purpose-built Rollup plugin in `build/`:

- Compile each `src/scss/**/tabulator*.scss` with `sass.compile` / `compileAsync`
  (modern API, `style: 'expanded'`, `sourceMap: true`, `loadPaths` for `@use`).
- Register every `result.loadedUrls` entry with `this.addWatchFile` so watch builds stay
  accurate.
- Run PostCSS 8.5.x on the compiled CSS with `cssnano@7` (or `lightningcss`) only when
  `minify` is true; drop `postcss-prettify` (formatting has no effect on `.min.css` and
  is cosmetic on `.css`). Add `autoprefixer` only if target browsers still require it.
- Emit `dist/css/<name>.css`, `dist/css/<name>.min.css`, and `.css.map` via
  `this.emitFile({ type: 'asset', fileName, source })`, preserving the current globby
  filename mapping so every output path stays the same.
- Use a `silenceDeprecations` option only as a temporary bridge if SCSS deprecations
  surface while migrating themes; remove it once clean.

Result: no legacy Sass API, no `postcss-prettify`, no `cssnano@5`/`svgo@2`, and no
browserslist/caniuse warnings from CSS minification. Diff the generated CSS against a
baseline build before merging.

## Phase 2 - Ordered major dev-dependency upgrades

Do not run a big-bang `npm update`. Upgrade in this order, testing after each:

1. **Test stack (partially complete):** `jest@30.5.2` and `babel-jest@30.5.2` are installed;
   this removed `inflight`. `babel-plugin-istanbul@8` and `test-exclude@7` are present.
   Remaining work is to investigate the `glob@10` / `glob@13` deprecation notices and
   confirm `npm run test:unit` passes after the upgrade.
2. **Bundler stack:** `rollup@5`, `@rollup/plugin-node-resolve@16`,
   `@rollup/plugin-terser@1.1+` (removes the `serialize-javascript` advisory),
   `rollup-plugin-license@3.8` (or replace the banner with a 5-line plugin to drop its
   `lodash`/`moment` transitive chain). Note `rollup@5` and `terser` config changes may
   be needed.
3. **ESLint 10:** migrate `eslint.config.js` from CJS `defineConfig` + `globals` to the
   current flat config; preserve `semi`, tab `indent`, `no-unused-vars`, `no-empty`,
   `no-fallthrough`/`no-inner-declarations`/`no-prototype-builtins` overrides and the
   `dist`/`examples` ignores. Consider enabling errors instead of `eslint-plugin-only-warn`
   once the tree is clean.
4. **Babel 8:** `babel.config.js` only matters for Jest (Rollup bundles plain ESM JS
   without Babel). Move to `@babel/preset-env@8` + `@babel/preset-typescript@8` with
   `babel-jest@30.5+`, or eliminate Babel entirely if Jest's native ESM/SWC path works.
5. **Types/tooling:** `typescript@7.1+`, `@types/node@26`, `@types/jest`, `globby@17`
   (ESM-only; `build/rollup.mjs` is already ESM), `@playwright/test@1.66+`,
   `fs-extra@11.4+`.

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
2. **Replace the CSS build plugin.** Add a small Rollup CSS plugin under `build/` that
   compiles every `src/scss/**/tabulator*.scss` file with modern Sass and registers loaded
   files for watch mode.
3. **Preserve CSS outputs during plugin migration.** Emit the same normal, minified, and
   source-map filenames. Compare all generated CSS against a baseline and review any
   differences before removing the old plugin.
4. **Replace the minifier and remove obsolete CSS packages.** Move minification to
   `cssnano@7` (or evaluate Lightning CSS), then remove `rollup-plugin-postcss`,
   `postcss-prettify`, and packages that are no longer needed. Confirm the `stable` and
   old PostCSS/SVGO dependency chains are gone.
5. **Resolve remaining glob deprecation notices.** Trace `glob@10` through `test-exclude@7`
   and `glob@13` through Jest. Check compatible upstream releases before considering
   overrides; avoid forcing an unsupported major into either dependency.
6. **Resolve the jsdom encoding warning.** Trace `whatwg-encoding` through
   `jest-environment-jsdom` / jsdom. Upgrade when the Jest environment supports a jsdom
   release that uses `@exodus/bytes`, then run the unit suite.
7. **Review the remaining dev-only advisories.** Once task 1 produces a consistent audit
   report, group findings by dependency chain and address them with focused upgrades.
   Keep runtime audit status separate from dev-toolchain findings.

## Definition of done

- `npm ci` and `npm ci --dry-run` succeed with no `inflight`, `stable`, or `glob@7` notices.
- `npm run build` emits zero warnings (no `legacy-js-api`, no browserslist/baseline notices).
- `npm ls inflight` is empty; `npm audit --omit=dev` is clean; known remaining dev-only
  advisories are documented with their upgrade blocker.
- `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run build`, and
  `npm run test:e2e` all pass, and `dist/` filenames/behaviour match the baseline.
