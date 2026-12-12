import { expect, test } from './fixtures';
import type { Browser, Page } from '@playwright/test';
import { deleteRooms, inside, openPair as openPairIn, placePin, preview, slice } from './helpers';

// Each test's room is deleted afterwards (SPEC §13.3): the suite's own rooms only.
const rooms: string[] = [];
test.afterEach(() => deleteRooms(rooms));
const openPair = (browser: Browser) => openPairIn(browser, rooms);

// Two browser contexts, one room, real Liveblocks (SPEC §13.2). Needs LIVEBLOCKS_SECRET_KEY:
// playwright.config skips @realtime specs without it. Presence only: no comments are created.

async function hoverMiddle(page: Page, type: string) {
  await slice(page, type).scrollIntoViewIfNeeded();
  const box = (await slice(page, type).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}

test.describe('presence @realtime', () => {
  test('[spec 4.3] Anna hovers Mixed cards → Boris sees an "Anna" cursor inside the Mixed cards box, also at Mobile 390', async ({
    browser,
  }) => {
    const { anna, boris } = await openPair(browser);
    await expect(anna.getByTestId('hud')).toContainText('1 peers');
    await expect(anna.getByText(/^Local mode/)).toHaveCount(0); // a live room says nothing about local mode (A22)
    await expect(boris.getByRole('button', { name: 'Comment mode' })).toBeVisible();
    await hoverMiddle(anna, 'mixed_cards');
    const peer = preview(boris).locator('live-review-overlay [data-lr=peer]', { hasText: 'Anna' });
    await slice(boris, 'mixed_cards').scrollIntoViewIfNeeded();
    await expect(peer).toBeVisible();
    await expect
      .poll(async () =>
        inside((await peer.boundingBox())!, (await slice(boris, 'mixed_cards').boundingBox())!, 40),
      )
      .toBe(true);
    // Boris at Mobile 390: anchors travel, pixels do not; the cursor still lands on Mixed cards.
    await boris.getByLabel(/Mobile/).check({ force: true });
    await slice(boris, 'mixed_cards').scrollIntoViewIfNeeded();
    await hoverMiddle(anna, 'mixed_cards');
    await expect
      .poll(async () =>
        inside((await peer.boundingBox())!, (await slice(boris, 'mixed_cards').boundingBox())!, 40),
      )
      .toBe(true);
    // Both top bars show the other's avatar.
    await expect(anna.getByLabel('People here')).toHaveText('B');
    await expect(boris.getByLabel('People here')).toHaveText('A');
  });

  test('[spec 12.2] Anna selects a slice by its chip → Boris sees a dashed outline with an "Anna" chip', async ({
    browser,
  }) => {
    const { anna, boris } = await openPair(browser);
    await hoverMiddle(anna, 'hero');
    await preview(anna).locator('live-review-overlay [data-lr=chip]').click();
    const outline = preview(boris).locator(
      'live-review-overlay [data-lr=highlight][data-kind=peer]',
    );
    await expect(outline).toBeVisible();
    await expect(outline.locator('[data-lr=chip]')).toHaveText('Anna');
    expect(
      inside((await outline.boundingBox())!, (await slice(boris, 'hero').boundingBox())!, 2),
    ).toBe(true);
  });

  test('[spec 11.5] Boris offline → Reconnecting bar, stale peers, Send disabled; online → "Back online"', async ({
    browser,
  }) => {
    test.setTimeout(120_000); // Liveblocks needs seconds to notice a lost socket and to come back
    const { anna, boris } = await openPair(browser);
    await hoverMiddle(anna, 'mixed_cards');
    await slice(boris, 'mixed_cards').scrollIntoViewIfNeeded();
    await expect(preview(boris).locator('live-review-overlay [data-lr=peer]')).toBeVisible();
    await boris.context().setOffline(true);
    await expect(boris.getByRole('status').filter({ hasText: /^Reconnecting…/ })).toBeVisible({
      timeout: 15000,
    });
    await expect(preview(boris).locator('live-review-overlay [data-lr=peer]')).toContainText(
      '(stale)',
    );
    await placePin(boris, 'hero', 0.5, 0.5); // scrolls the hero into view first
    await boris.getByRole('textbox', { name: 'Comment' }).fill('offline');
    await expect(boris.getByRole('button', { name: 'Send' })).toBeDisabled();
    // The "lost" toast (after lostConnectionTimeout) is the visible state to wait for; "restored" follows it.
    await expect(boris.getByRole('status').filter({ hasText: 'Connection lost' })).toBeVisible({
      timeout: 15000,
    });
    await boris.context().setOffline(false);
    await expect(boris.getByRole('status').filter({ hasText: 'Back online' })).toBeVisible({
      timeout: 20000,
    });
    await expect(boris.getByRole('button', { name: 'Send' })).toBeEnabled();
  });
});
