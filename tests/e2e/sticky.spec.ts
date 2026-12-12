import { expect, test } from './fixtures';
import { inside, openRoom, placePin, preview, slice, waitForSettled } from './helpers';

test.describe('sticky header (SPEC §9.6)', () => {
  test('[spec 9.6] a pin on the sticky nav stays inside it after scrolling 2000 px; a pin under the header is clipped', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await placePin(page, 'nav_bar', 0.8, 0.5);
    await page.getByRole('textbox', { name: 'Comment' }).fill('On the nav');
    await page.getByRole('button', { name: 'Send' }).click();
    await placePin(page, 'hero', 0.5, 0.08);
    await page.getByRole('textbox', { name: 'Comment' }).fill('Near the top of the hero');
    await page.getByRole('button', { name: 'Send' }).click();

    const navPin = preview(page).locator(
      'live-review-overlay [data-lr=pin][aria-label="Thread 1 by Anna"]',
    );
    const heroPin = preview(page).locator(
      'live-review-overlay [data-lr=pin][aria-label="Thread 2 by Anna"]',
    );
    await expect(navPin).toBeVisible();
    await expect(heroPin).toBeVisible();

    await preview(page)
      .locator('body')
      .evaluate(() => window.scrollTo(0, 2000));
    await page.waitForTimeout(300);
    expect(
      inside((await navPin.boundingBox())!, (await slice(page, 'nav_bar').boundingBox())!),
    ).toBe(true);
    // The hero is under the header now: its pin is clipped by the flow layer's clip-path.
    const nav = (await slice(page, 'nav_bar').boundingBox())!;
    const visible = await heroPin.evaluate((el, navBottom) => {
      const r = el.getBoundingClientRect();
      const probe = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.bottom > 0 && r.top < navBottom
        ? probe.some((n) => n === el || n.shadowRoot?.contains(el))
        : null;
    }, nav.y + nav.height);
    expect(visible).not.toBe(true);
  });
});
