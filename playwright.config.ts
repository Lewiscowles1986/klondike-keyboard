import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 5273);

/**
 * Runs against a production build by default, so the suite exercises the
 * artifact that actually deploys (including vite `base` rebasing and the
 * Tailwind theme output). Set E2E_DEV=1 for a fast local iteration loop
 * against the dev server instead.
 */
const useDevServer = process.env.E2E_DEV === '1';

export default defineConfig({
  testDir: './e2e',
  // The production mode compiles before serving, so the first test can wait on
  // the build. 30s (the default) is too tight for that cold start.
  timeout: useDevServer ? 30_000 : 90_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A cold dev-server compile on the first hit is the one genuinely racy moment.
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 1 : 2,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Locally we reuse the installed Chrome; CI installs Playwright's build.
        ...(process.env.CI ? {} : { channel: 'chrome' }),
      },
    },
  ],
  webServer: {
    command: useDevServer
      ? `npm run dev -- --port ${PORT}`
      : `npm run build && npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
