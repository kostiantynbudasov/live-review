import { defineConfig } from 'vitest/config';

// Review-app logic lives in plain modules (bridge, devices, threads) and is tested here in
// Node/jsdom. Nothing in these tests measures layout (ADR-004).
export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    expect: { requireAssertions: true },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'server/**/*.ts'],
      reporter: ['text-summary'],
    },
  },
});
