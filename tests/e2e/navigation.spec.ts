import { expect, test } from './fixtures';
import { openRoom, preview, slice, waitForSettled, placePin } from './helpers';

test.describe('navigation inside the iframe (SPEC §10.5, ADR-003)', () => {
  test('[spec 13.2] the suite runs at the documented viewport', async ({ page }) => {
    expect(page.viewportSize()).toEqual({ width: 1800, height: 1000 });
  });

  test('[spec 10.5] a full navigation back to the homepage switches the sidebar page and produces no false orphan', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await preview(page).getByRole('link', { name: 'About' }).click();
    await expect(page.getByRole('heading', { name: 'Threads · /about' })).toBeVisible();
    await waitForSettled(page);
    await placePin(page, 'card_grid', 0.5, 0.5);
    await page.getByRole('textbox', { name: 'Comment' }).fill('On the about page');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('article', { name: 'Thread 1 by Anna' })).toBeVisible();
    // A full navigation: the brand link reloads the document, so the overlay sends a fresh ready.
    await preview(page).getByRole('link', { name: 'Northwind Studio' }).click();
    await expect(preview(page).locator('[data-slice-type=mixed_cards]')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Threads · /' })).toBeVisible();
    await waitForSettled(page);
    await expect(page.getByRole('region', { name: 'Orphaned · slice removed' })).toHaveCount(0);
    await expect(
      page.getByText('No comments on this page. Press C and click a slice.'),
    ).toBeVisible();
  });

  test('[spec 7.6] a simulated edit on the homepage does not leak into /about', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await slice(page, 'mixed_cards').scrollIntoViewIfNeeded();
    const mixed = (await slice(page, 'mixed_cards').boundingBox())!;
    await page.mouse.move(mixed.x + 40, mixed.y + 40);
    await preview(page).locator('live-review-overlay [data-lr=chip]').click();
    await page.getByRole('button', { name: 'Simulated edit' }).click();
    await page.getByRole('menuitem', { name: 'Move up' }).click();
    await expect
      .poll(async () =>
        (
          await preview(page)
            .locator('[data-slice-type]')
            .evaluateAll((els) => els.map((e) => e.getAttribute('data-slice-type')))
        ).slice(0, 3),
      )
      .toEqual(['nav_bar', 'mixed_cards', 'hero']);
    await preview(page).getByRole('link', { name: 'About' }).click();
    await expect(page.getByRole('heading', { name: 'Threads · /about' })).toBeVisible();
    await expect(preview(page).locator('[data-slice-type=card_grid]')).toHaveCount(2);
    await expect
      .poll(() =>
        preview(page)
          .locator('body')
          .evaluate(() => location.search),
      )
      .toBe('');
  });

  test('[spec 7.6] a simulated edit on the homepage does not leak into /about after a full navigation', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await slice(page, 'mixed_cards').scrollIntoViewIfNeeded();
    const mixed = (await slice(page, 'mixed_cards').boundingBox())!;
    await page.mouse.move(mixed.x + 40, mixed.y + 40);
    await preview(page).locator('live-review-overlay [data-lr=chip]').click();
    await page.getByRole('button', { name: 'Simulated edit' }).click();
    await page.getByRole('menuitem', { name: 'Move up' }).click();
    await expect
      .poll(() =>
        preview(page)
          .locator('body')
          .evaluate(() => location.search),
      )
      .toContain('order=');
    // A full navigation: a new document, a fresh ready, and the order of "/" must not follow.
    await preview(page)
      .locator('body')
      .evaluate(() => location.assign('/about'));
    await expect(page.getByRole('heading', { name: 'Threads · /about' })).toBeVisible();
    await waitForSettled(page);
    await expect(preview(page).locator('[data-slice-type=card_grid]')).toHaveCount(2);
    await expect
      .poll(() =>
        preview(page)
          .locator('body')
          .evaluate(() => location.search),
      )
      .toBe('');
  });

  test('[spec 7.6] a previewed page keeps its own query string across a reconnect', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await preview(page)
      .locator('body')
      .evaluate(() => location.assign('/about?utm_source=x'));
    await expect(page.getByRole('heading', { name: 'Threads · /about' })).toBeVisible();
    await waitForSettled(page);
    await page.waitForTimeout(500);
    await expect
      .poll(() =>
        preview(page)
          .locator('body')
          .evaluate(() => location.search),
      )
      .toBe('?utm_source=x');
  });
});
