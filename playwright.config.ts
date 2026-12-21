import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/e2e',
  preserveOutput: 'failures-only',
  timeout: 35000,
  expect: { timeout: 5000 },
  workers: 3,
  use: {
    acceptDownloads: true,
    viewport: { width: 1320, height: 880 },
    actionTimeout: 7000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
