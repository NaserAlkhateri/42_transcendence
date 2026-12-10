import { defineConfig, devices } from '@playwright/test'

/**
 * Sijil end-to-end tests (HA-07). The suite runs against a running stack:
 * - local: `npx vite preview` (proxies /api to uvicorn on :8000) -> E2E_BASE_URL=http://localhost:4173
 * - Docker Compose: Caddy on https://localhost:8443 (self-signed) -> E2E_BASE_URL=https://localhost:8443
 * Demo accounts come from the backend seed; E2E_DEMO_PASSWORD must equal SEED_DEMO_PASSWORD.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:4173'

export default defineConfig({
  testDir: './tests',
  // Tests write to one shared seeded database; keep workers low so sign-in throttles and data stay predictable.
  fullyParallel: false,
  workers: process.env.CI ? 1 : 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    ignoreHTTPSErrors: true,
    locale: 'en-US',
    timezoneId: 'Asia/Dubai',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'msedge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
    // Phone-sized Chromium for the responsive checks only (375 px, touch).
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } }, grep: /@mobile/ },
  ],
})
