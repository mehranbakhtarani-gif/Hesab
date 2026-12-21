import { defineConfig, devices } from '@playwright/test';

const deployedBaseURL = process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  // Each test receives an isolated browser context; allow tests within a spec file to run concurrently.
  fullyParallel: true,
  workers: process.env.CI ? 4 : undefined,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: deployedBaseURL ?? 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    // Run against the branded Google Chrome Stable channel installed by CI.
    channel: 'chrome',
  },
  ...(deployedBaseURL ? {} : {
    webServer: {
      command: process.env.P2P_E2E_DEV === 'true'
        ? 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort'
        : 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  }),
});
