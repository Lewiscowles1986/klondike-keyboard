import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 5273);

/** Against a production build by default, so the suite tests what deploys; `E2E_DEV=1` uses the dev server. */
const useDevServer = process.env.E2E_DEV === '1';

export default defineConfig({
  testDir: './e2e',
  // The screenshot project writes documentation images, so it is not part of a test run.
  testIgnore: '**/screenshots/**',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 1 : 2,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    // The app honours the preference, so tests see the same still interface a player would (D29).
    reducedMotion: 'reduce',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // CI needs the full Chromium build, since the headless shell cannot move focus between tabs.
        channel: process.env.CI ? 'chromium' : 'chrome',
      },
    },
  ],
  webServer: {
    command: useDevServer
      ? `npm run dev -- --port ${PORT}`
      : `npm run build && npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Reuse only on the dev server: a stale preview would validate an old build.
    reuseExistingServer: useDevServer && !process.env.CI,
    timeout: 180_000,
  },
});
