import { expect, test } from './fixtures';
import { openRoom, placePin, waitForSettled } from './helpers';

test.describe('thread cap (SPEC §12.1)', () => {
  test('[spec 12.1] the 10th thread fills the room: the composer says so instead of a textbox', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    // Local mode is forced by fixtures.ts, so no real comment is ever created here.
    await openRoom(page);
    await waitForSettled(page);
    for (let i = 1; i <= 10; i++) {
      await placePin(page, 'hero', 0.2 + i * 0.05, 0.5);
      await page.getByRole('textbox', { name: 'Comment' }).fill(`Comment ${i}`);
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByRole('article', { name: `Thread ${i} by Anna` })).toBeVisible();
    }
    await placePin(page, 'hero', 0.5, 0.7);
    await expect(page.getByRole('alert')).toHaveText('This demo room has reached its 10 threads.');
    await expect(page.getByRole('textbox', { name: 'Comment' })).toHaveCount(0);
  });
});
