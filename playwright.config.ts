import { defineConfig, devices } from '@playwright/test';

/** Set BASE_URL to run the same tests against a deployed copy. */
const deployed = process.env.BASE_URL;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL: deployed ?? 'http://localhost:5181', actionTimeout: 15_000, viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', testIgnore: /(?:phone|public)\.spec/ },
    { name: 'phone', testMatch: /phone\.spec/, use: { ...devices['Pixel 7'] } },
    ...(deployed?.startsWith('https:') ? [{ name: 'public', testMatch: /public\.spec/, use: { actionTimeout: 30_000 } }] : []),
  ],
  // Recorded answers of the real models, so the tests need no account and use no allowance.
  ...(deployed ? {} : { webServer: { command: 'npm run preview:recorded', url: 'http://localhost:5181', reuseExistingServer: true, timeout: 90_000 } }),
});
