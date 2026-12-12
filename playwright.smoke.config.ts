import { defineConfig, devices } from '@playwright/test';

// The nightly production smoke (SPEC §14.3): no web servers, no secrets, no comments. It opens
// the deployed review app and asserts what a visitor sees when everything is healthy, so a revoked
// key, a spent rooms quota or a broken deploy shows up as a red scheduled run instead of a silent
// local mode (the comments quota is not visible to a read-only check). Point it elsewhere with
// SMOKE_REVIEW_URL / SMOKE_SITE_URL.
export default defineConfig({
  testDir: 'tests/smoke',
  timeout: 60_000,
  expect: { timeout: 20_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1800, height: 1000 },
    baseURL: process.env.SMOKE_REVIEW_URL ?? 'https://live-review-demo.vercel.app',
    trace: 'retain-on-failure',
  },
});
