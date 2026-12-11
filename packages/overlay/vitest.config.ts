import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Layout is measured here (getBoundingClientRect, getClientRects, getComputedStyle), so the
// tests run in a real Chromium, never jsdom (ADR-004).
export default defineConfig({
  server: { fs: { allow: ['../..'] } },
  test: {
    include: ['src/**/*.test.ts'],
    globals: true,
    expect: { requireAssertions: true },
    coverage: { provider: 'v8', include: ['src/**'], reporter: ['text-summary'] },
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
      screenshotFailures: false,
    },
  },
});
