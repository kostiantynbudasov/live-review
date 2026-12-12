import { readdirSync } from 'node:fs';
import { expect, test } from './fixtures';
import { REVIEW } from './helpers';

// Runs only in `pnpm e2e:build` (SPEC §13.4): there `api/` is served the way Vercel runs it,
// one transpiled file per module under Node's ESM loader. The dev server mounts the handlers
// through Vite, which resolves imports Node would not, so every function crashed in production
// while every dev spec passed (CHECKS.md). The key-free specs never reach a function either:
// fixtures.ts answers the auth probe in the browser. This spec calls each one over HTTP.
const FUNCTIONS = readdirSync('apps/review/api')
  .filter((f) => f.endsWith('.ts'))
  .map((f) => f.replace(/\.ts$/, ''));

test.describe('built functions @build', () => {
  test('[spec 14.2] every function in apps/review/api loads and answers with its own status, never a crash', async ({
    request,
  }) => {
    expect(FUNCTIONS.length).toBeGreaterThan(0);
    for (const name of FUNCTIONS) {
      for (const method of ['GET', 'POST'] as const) {
        const answer = await request.fetch(`${REVIEW}/api/${name}`, { method, data: {} });
        // Its own error (400, 401, 405, 503…) is an answer; 500 FUNCTION_INVOCATION_FAILED is a crash.
        const body = await answer.text();
        expect(
          body.includes('FUNCTION_INVOCATION_FAILED') ? 500 : answer.status(),
          `${method} /api/${name} crashed; the serve-review-build log has the stack`,
        ).not.toBe(500);
      }
    }
  });

  test('[spec 14.2] without a key the functions say so: auth and threads 503 no-key, cleanup 401', async ({
    request,
  }) => {
    const auth = await request.post(`${REVIEW}/api/liveblocks-auth`, {
      data: { room: 'lr-demo:abcdefghijklmnop', as: 'anna' },
    });
    expect(auth.status()).toBe(503);
    expect(await auth.json()).toMatchObject({ error: 'no-key' });
    const threads = await request.get(`${REVIEW}/api/threads?room=lr-demo:abcdefghijklmnop`);
    expect(threads.status()).toBe(503);
    expect((await request.get(`${REVIEW}/api/cleanup`)).status()).toBe(401);
  });
});
