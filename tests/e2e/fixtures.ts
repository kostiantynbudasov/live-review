import { test as base, expect } from '@playwright/test';

/**
 * Every spec imports `test` from here. A test whose title does not carry `@realtime` gets a
 * context-level guard (SPEC §13.3): the review app's auth probe answers 503, so the room runs in
 * local mode, and every request to `liveblocks.io` is aborted *and counted*; the test fails in
 * teardown if that count is not zero. So a key on the dev server cannot make a key-free spec
 * create rooms or comments, and a spec that reaches Liveblocks by accident fails loudly.
 */
export const test = base.extend<{ liveblocksGuard: void }>({
  liveblocksGuard: [
    async ({ context }, use, testInfo) => {
      const realtime = /@realtime/.test(testInfo.titlePath.join(' '));
      const reached: string[] = [];
      if (!realtime) {
        await context.route(/liveblocks\.io/, (route) => {
          reached.push(route.request().url());
          void route.abort();
        });
        await context.route('**/api/liveblocks-auth', (route) =>
          route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: '{"error":"no-key"}',
          }),
        );
      }
      await use();
      if (!realtime) {
        expect(reached, 'a key-free spec must never reach Liveblocks (SPEC §13.3)').toEqual([]);
      }
    },
    { auto: true },
  ],
});

export { expect };
