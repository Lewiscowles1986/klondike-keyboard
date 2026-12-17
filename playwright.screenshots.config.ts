import { defineConfig, devices } from '@playwright/test';
import baseConfig from './playwright.config';

/** Captures the documentation screenshots; apart from the e2e suite, since it writes files rather than asserting. */
export default defineConfig({
  ...baseConfig,
  testDir: './e2e/screenshots',
  testMatch: '**/*.spec.ts',
  testIgnore: [],
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    ...baseConfig.use,
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    trace: 'off',
  },
  projects: [
    {
      name: 'screenshots',
      use: {
        ...devices['Desktop Chrome'],
        channel: process.env.CI ? 'chromium' : 'chrome',
        viewport: { width: 1280, height: 900 },
        deviceScaleFactor: 1,
      },
    },
  ],
});
