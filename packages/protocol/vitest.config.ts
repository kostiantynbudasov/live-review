import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.ts'],
    expect: { requireAssertions: true },
    coverage: { provider: 'v8', include: ['src/**'], reporter: ['text-summary'] },
  },
});
