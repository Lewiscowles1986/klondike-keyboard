# Run the test suites

There are two suites: unit tests under Jest, and end-to-end tests under Playwright.

## Unit tests

```bash
npm test
```

Jest runs everything ending in `.test.ts` or `.test.tsx` outside `e2e/`. Coverage is collected on every run.

## End-to-end tests

```bash
npm run test:e2e
```

This builds `dist/` and serves it, so the suite exercises the artifact that deploys, including the `/klondike-keyboard/` base path. The first run needs a browser:

```bash
npx playwright install chromium
```

Locally the suite uses your installed Google Chrome; in CI it uses Playwright's bundled Chromium, because the headless shell cannot move focus between tabs.

## A faster loop

To run against the dev server instead of a build:

```bash
E2E_DEV=1 npm run test:e2e
```

Only use this when you are not testing the build itself, the service worker, or the base path.

## Regenerate generated docs and screenshots

```bash
npm run docs:generate
npm run docs:screenshots
```

`docs:generate` rewrites the reference pages from source; a unit test fails if they are stale. `docs:screenshots` rewrites the images in `docs/assets/screenshots` from a seeded deal.
