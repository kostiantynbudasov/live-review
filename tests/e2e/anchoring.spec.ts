import { expect, test } from './fixtures';
import { inside, openRoom, placePin, preview, slice, waitForSettled } from './helpers';

test.describe('pin follows its slice (SPEC §10, single tab, local threads)', () => {
  test('[spec 10.6, 10.5] Move up: the pin stays inside Mixed cards, which is now above Hero; Remove orphans it under a one-line badge centred on Re-attach; Reset brings it back', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await placePin(page, 'mixed_cards', 0.3, 0.6);
    await page.getByRole('textbox', { name: 'Comment' }).fill('Swap the stat for a quote');
    await page.getByRole('button', { name: 'Send' }).click();

    const pin = preview(page).locator('live-review-overlay [data-lr=pin]');
    await expect(pin).toHaveAttribute('aria-label', 'Thread 1 by Anna');
    await expect(page.getByRole('article', { name: 'Thread 1 by Anna' })).toContainText(
      'Swap the stat for a quote',
    );
    expect(
      inside((await pin.boundingBox())!, (await slice(page, 'mixed_cards').boundingBox())!),
    ).toBe(true);

    // select Mixed cards through its chip, then Simulated edit → Move up
    const mixed = (await slice(page, 'mixed_cards').boundingBox())!;
    await page.mouse.move(mixed.x + 40, mixed.y + 40);
    await preview(page).locator('live-review-overlay [data-lr=chip]').click();
    await page.getByRole('button', { name: 'Simulated edit' }).click();
    await page.getByRole('menuitem', { name: 'Move up' }).click();

    await expect
      .poll(async () => {
        const types = await preview(page)
          .locator('[data-slice-type]')
          .evaluateAll((els) => els.map((e) => e.getAttribute('data-slice-type')));
        return types.slice(0, 3);
      })
      .toEqual(['nav_bar', 'mixed_cards', 'hero']);
    await expect
      .poll(async () =>
        inside((await pin.boundingBox())!, (await slice(page, 'mixed_cards').boundingBox())!),
      )
      .toBe(true);
    expect((await pin.boundingBox())!.y).toBeLessThan((await slice(page, 'hero').boundingBox())!.y);

    // Remove → orphaned
    await page.getByRole('button', { name: 'Simulated edit' }).click();
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    await expect(preview(page).locator('[data-slice-type=mixed_cards]')).toHaveCount(0);
    await expect(pin).toHaveCount(0);
    const orphaned = page.getByRole('region', { name: 'Orphaned · slice removed' });
    await expect(orphaned.getByRole('article', { name: 'Thread 1 by Anna' })).toContainText(
      'was on Mixed cards',
    );
    // [spec 10.5] the badge sits centred on the action row, on one line, and the row fits the sidebar
    const badge = orphaned.getByText('was on Mixed cards');
    const badgeBox = (await badge.boundingBox())!;
    const reattachBox = (await orphaned.getByRole('button', { name: 'Re-attach' }).boundingBox())!;
    expect(
      Math.abs(badgeBox.y + badgeBox.height / 2 - (reattachBox.y + reattachBox.height / 2)),
    ).toBeLessThanOrEqual(1);
    expect(badgeBox.height).toBeLessThan(reattachBox.height);
    expect(
      await badge.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      }),
    ).toBe(1);
    const sidebar = (await page.getByRole('complementary', { name: 'Threads' }).boundingBox())!;
    for (const item of await orphaned.getByRole('article').locator('.actions > *').all()) {
      expect(inside((await item.boundingBox())!, sidebar, 0)).toBe(true);
    }

    // Reset → back
    await page.getByRole('button', { name: 'Simulated edit' }).click();
    await page.getByRole('menuitem', { name: 'Reset to published order' }).click();
    await expect(pin).toHaveCount(1);
    await expect
      .poll(async () =>
        inside((await pin.boundingBox())!, (await slice(page, 'mixed_cards').boundingBox())!),
      )
      .toBe(true);
    await expect(page.getByRole('region', { name: 'Orphaned · slice removed' })).toHaveCount(0);
  });

  test('[spec 9.7] the split_feature highlight covers both the section and the aside', async ({
    page,
  }) => {
    await openRoom(page);
    const section = preview(page).locator('section[data-slice-type=split_feature]');
    await section.scrollIntoViewIfNeeded();
    const s = (await section.boundingBox())!;
    await page.mouse.move(s.x + 30, s.y + 30);
    const highlight = preview(page).locator(
      'live-review-overlay [data-lr=highlight][data-kind=hover]',
    );
    await expect(highlight).toHaveCount(1);
    const h = (await highlight.boundingBox())!;
    const aside = (await preview(page)
      .locator('section[data-slice-type=split_feature] + aside')
      .boundingBox())!;
    expect(inside(s, h)).toBe(true);
    expect(inside(aside, h)).toBe(true);
    await expect(preview(page).locator('live-review-overlay [data-lr=chip]')).toHaveText(
      'Split feature · 6',
    );
  });

  test('[spec 12.1] C toggles comment mode and Esc leaves it, except while typing in the composer', async ({
    page,
  }) => {
    await openRoom(page);
    const toggle = page.getByRole('button', { name: 'Comment mode' });
    await placePin(page, 'hero', 0.5, 0.5);
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('textbox', { name: 'Comment' }).pressSequentially('c');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('textbox', { name: 'Comment' })).toHaveValue('c');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await preview(page)
      .locator('body')
      .click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('c');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Comment mode' }).focus();
    await page.keyboard.press('c');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });
});
