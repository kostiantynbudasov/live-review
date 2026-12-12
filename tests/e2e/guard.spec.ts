import { test } from './fixtures';
import { REVIEW } from './helpers';

// The guard of fixtures.ts, seen red on purpose: a key-free test that reaches Liveblocks must fail
// in teardown. `test.fail` makes that expected, so this spec passes only while the guard works.
test.describe('key-free guard (SPEC §13.3)', () => {
  test('a stray request to liveblocks.io fails the test', async ({ page }) => {
    test.fail(true, 'the guard must count the request and fail the teardown');
    await page.goto(`${REVIEW}/`);
    await page.evaluate(() => fetch('https://api.liveblocks.io/v2/rooms').catch(() => null));
  });
});
