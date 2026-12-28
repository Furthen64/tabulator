# Tech Stack

Dependency overview for Tabulator 6.7.1. Versions are the ones pinned in
`package-lock.json`.

## Runtime

**None.** The shipped library is vanilla JS with zero runtime dependencies;
everything below is dev-only and never reaches `dist/`.

```
tabulator-tables (dist/)
└── no dependencies - src/js is self-contained ES modules, bundled at build time
```

## Build toolchain (`npm run build`)

```
rollup@5.2.1                          bundler (build/rollup.mjs)
├── @rollup/plugin-node-resolve@16.1.0
├── @rollup/plugin-terser@1.1.0       minified JS output
├── rollup-plugin-license@3.8.0       license banner generation
│   ├── lodash@4.18.1
│   ├── moment@2.31.0
│   └── magic-string, commenting, spdx-* (metadata helpers)
├── globby@17.0.0                     SCSS entry discovery
├── fs-extra@11.4.1                   file operations
└── build/CSSPlugin.mjs (in-repo)     custom CSS pipeline, replaces
    │                                 rollup-plugin-postcss + postcss-prettify
    ├── sass@1.93.2                   Dart Sass, modern compile API
    ├── postcss@8.5.35                AST handling / source maps
    └── cssnano@7.1.9                 minification only
        └── cssnano-preset-default@7.x
            └── postcss-svgo@7.1.3 → svgo@4.1.0 → css-select@6, css-what@7, domutils@3
```

## Tests

```
jest@30.5.2                           unit tests (jsdom), test/unit/
├── babel-jest@30.5.2                 ESM/TS transform for specs
│   ├── @babel/core@8.1.9
│   │   ├── @babel/preset-env@8.1.5
│   │   └── @babel/preset-typescript@8.1.8
│   └── babel-preset-jest@30.5.0
│       └── babel-preset-current-node-syntax@1.2.0
│           └── ~16 frozen Babel-7-era syntax plugins (peer-range noise at install)
├── jest-environment-jsdom@30.5.2
│   └── jsdom@26.1.0 → parse5@7, ws@8, whatwg-encoding@3 (deprecated)
├── @jest/transform → babel-plugin-istanbul@8 → test-exclude@7 → glob@10
└── jest-config/runtime/reporters → glob@13

@playwright/test@1.66.1               e2e tests (chromium), test/e2e/
serve@14.2.8                          static server for the e2e fixture pages
vue@3.5.48                            ReactiveData specs only
luxon@3.7.2                           date/format specs only
```

## Lint & typecheck

```
eslint@10.17.0                        flat config (eslint.config.mjs), lints src/
└── globals@17.15.1                   browser/global name definitions
typescript@7.1.2                      tsc --noEmit over test/unit/**/*.ts
├── @types/jest@30.0.0
└── @types/node@26.6.12
```

## Notes

- `npm audit --omit=dev` is clean and enforced in CI; remaining dev-only audit
  findings sit in the Jest/jsdom chains above, blocked on upstream releases.
- `src/js/modules/Edit/defaults/editors/*` mention luxon/moment/dayjs as
  *user-supplied* datetime editor options (loaded from CDN at runtime); they are
  not imports and not bundled.