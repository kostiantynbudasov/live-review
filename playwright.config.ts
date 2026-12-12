import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

// The repository-root `.env` holds LIVEBLOCKS_SECRET_KEY (SPEC §13.3): the `@realtime`
// gate and the specs' room cleanup read it from here. Values already in the shell win.
try {
  for (const [key, value] of Object.entries(
    parseEnv(readFileSync(new URL('.env', import.meta.url), 'utf8')),
  )) {
    process.env[key] ??= value;
  }
} catch {
  // no .env: @realtime specs are skipped
}

// Two web servers on two *sites*: the Next site on localhost:3000 and the review app on
// 127.0.0.1:5173 (SPEC §5.3, §13.2). Chromium only (ADR-004).
//
// PROD_BUILD=1 (`pnpm e2e:build`, SPEC §13.4) runs the same key-free specs against production
// builds instead: `next build && next start`, and `vite build` served with `api/` run as Vercel
// runs it (scripts/serve-review-build.mjs). Two faults reached production because dev servers
// hide them (CHECKS.md). Other ports, so it runs beside `pnpm dev`; no key reaches the functions.
const PROD_BUILD = process.env.PROD_BUILD === '1';
if (PROD_BUILD) {
  process.env.REVIEW_ORIGIN ??= 'http://127.0.0.1:4173';
  process.env.SITE_ORIGIN ??= 'http://localhost:3100';
}
const REVIEW = process.env.REVIEW_ORIGIN ?? 'http://127.0.0.1:5173';
const SITE = process.env.SITE_ORIGIN ?? 'http://localhost:3000';
const SITE_PORT = new URL(SITE).port || '80';
const hasKey = Boolean(process.env.LIVEBLOCKS_SECRET_KEY) && !PROD_BUILD;
// @realtime needs a key; @build specs need the production servers; @dev specs use a dev-only hook
// (`lr-fake-peer`, compiled out of the production bundle).
const grepInvert = [hasKey ? null : '@realtime', PROD_BUILD ? '@dev' : '@build'].filter(Boolean);
const VIEWPORT = { width: 1800, height: 1000 };

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  // @realtime specs need LIVEBLOCKS_SECRET_KEY (SPEC §13.3, §5.2); without it they are skipped with a notice.
  ...(grepInvert.length ? { grepInvert: new RegExp(grepInvert.join('|')) } : {}),
  use: { baseURL: REVIEW, trace: 'retain-on-failure' },
  // 1800 wide: the Desktop 1440 frame fits next to the 340 px sidebar at scale 1, so clicks derived
  // from boxes land where a person would click. Set after the device preset, which carries its own
  // viewport. navigation.spec.ts asserts the effective size.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: VIEWPORT } }],
  webServer: PROD_BUILD
    ? [
        {
          command: 'pnpm --filter @live-review/site build && pnpm --filter @live-review/site start',
          url: SITE,
          env: { SITE_PORT, NEXT_PUBLIC_REVIEW_ORIGINS: REVIEW },
          reuseExistingServer: false,
          timeout: 240_000,
        },
        {
          command: 'pnpm --filter @live-review/review build && node scripts/serve-review-build.mjs',
          url: REVIEW,
          env: { SITE_ORIGIN: SITE, REVIEW_ORIGIN: REVIEW, LIVEBLOCKS_SECRET_KEY: '' },
          reuseExistingServer: false,
          timeout: 240_000,
        },
      ]
    : [
        {
          command: 'pnpm --filter @live-review/site dev',
          url: SITE,
          env: { SITE_PORT },
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
        {
          command: 'pnpm --filter @live-review/review dev',
          url: REVIEW,
          env: { SITE_ORIGIN: SITE },
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      ],
});
