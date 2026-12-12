import { expect, test } from './fixtures';
import { inside, openRoom, placePin, preview, slice, waitForSettled } from './helpers';

test.describe('animation (SPEC §9.8)', () => {
  test('[spec 9.8] during Replay animation the pin stays inside the reveal banner on every sample', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await slice(page, 'reveal_banner').scrollIntoViewIfNeeded();
    await expect(preview(page).locator('.lr-reveal')).toHaveAttribute('data-revealed', 'true');
    await placePin(page, 'reveal_banner', 0.5, 0.5);
    await page.getByRole('textbox', { name: 'Comment' }).fill('Moving target');
    await page.getByRole('button', { name: 'Send' }).click();
    const pin = preview(page).locator('live-review-overlay [data-lr=pin]');
    await expect(pin).toBeVisible();

    const before = (await slice(page, 'reveal_banner').boundingBox())!;
    await preview(page).getByRole('button', { name: 'Replay animation' }).click();
    const samples: boolean[] = [];
    const tops: number[] = [];
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(120);
      const p = await pin.boundingBox();
      const s = await slice(page, 'reveal_banner').boundingBox();
      tops.push(s!.y);
      samples.push(Boolean(p && s && inside(p, s, 2)));
    }
    expect(samples).toEqual([true, true, true, true, true]);
    // The slice really moved: at least one sample sits lower than the resting position.
    expect(Math.max(...tops)).toBeGreaterThan(before.y + 10);
  });
});
