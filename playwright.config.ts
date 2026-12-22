import { defineConfig, devices } from '@playwright/test';

const deployedBaseURL = process.env.PLAYWRIGHT_BASE_URL;
const productionPwaRun = process.env.P2P_E2E_PRODUCTION === 'true';

export default defineConfig({
  testDir: './tests/e2e',
  // Source-import integration specs run against Vite in dedicated CI steps.
  // The broad browser suite runs against the production preview so PWA
  // manifest and service-worker assertions exercise the built artifact.
  testIgnore: productionPwaRun
    ? [
        '**/three-peer-transport.spec.ts',
        '**/p2p-app-receive.spec.ts',
        '**/lifecycle-v2-atomicity.spec.ts',
      ]
    : [],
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
        ? 'npx vite --host 127.0.0.1 --port 4173 --strictPort'
        : 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  }),
});
