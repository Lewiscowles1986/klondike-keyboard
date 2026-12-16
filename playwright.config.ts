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
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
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
        // Locally we reuse the installed Chrome. In CI, `channel` selects the
        // full "Chromium for Testing" build rather than the headless shell:
        // the shell does not move window focus between tabs at all, which the
        // real-tab-switch test depends on. CI installs it with
        // `playwright install chromium`, so no extra download is needed.
        channel: process.env.CI ? 'chromium' : 'chrome',
      },
    },
  ],
  webServer: {
    command: useDevServer
      ? `npm run dev -- --port ${PORT}`
      : `npm run build && npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Reuse is convenient when iterating on the dev server, but in production
    // mode a stale preview on the port would silently validate an old build.
    reuseExistingServer: useDevServer && !process.env.CI,
    timeout: 180_000,
  },
});
