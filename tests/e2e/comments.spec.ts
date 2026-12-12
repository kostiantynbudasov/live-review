import { expect, test } from './fixtures';
import type { Browser, Page } from '@playwright/test';
import { deleteRooms, inside, placePin, preview, REVIEW, slice, waitForSettled } from './helpers';

// Shared comments through Liveblocks (SPEC §11.3, §13.2 `collaboration.spec.ts` › pin follows
// slice / orphan). Two contexts, one room, 2 comments per run in all; rooms are deleted after.

const rooms: string[] = [];
test.afterEach(() => deleteRooms(rooms));

async function openPair(browser: Browser) {
  const anna = await (await browser.newContext()).newPage();
  await anna.goto(`${REVIEW}/`);
  const href = await anna.getByRole('link', { name: 'Open as Anna' }).getAttribute('href');
  const url = new URL(href!, REVIEW);
  url.searchParams.set('lr-debug', '1');
  await anna.goto(url.toString());
  url.searchParams.set('as', 'boris');
  const boris = await (await browser.newContext()).newPage();
  await boris.goto(url.toString());
  for (const p of [anna, boris]) {
    await expect(p.getByTestId('hud')).toContainText('collab: live · connected');
    await waitForSettled(p);
  }
  rooms.push(decodeURIComponent(url.pathname.split('/').pop()!));
  return { anna, boris, url };
}

async function comment(page: Page, type: string, dx: number, dy: number, text: string) {
  await placePin(page, type, dx, dy);
  await page.getByRole('textbox', { name: 'Comment' }).fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
}

const pinOf = (page: Page, label: string) =>
  preview(page).locator(`live-review-overlay [data-lr=pin][aria-label="${label}"]`);

async function selectByChip(page: Page, type: string) {
  await slice(page, type).scrollIntoViewIfNeeded();
  const box = (await slice(page, type).boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 40);
  // The hover chip only: a selected slice keeps a chip of its own (SPEC §12.2).
  await preview(page)
    .locator('live-review-overlay [data-lr=highlight][data-kind=hover] [data-lr=chip]')
    .click();
}

test.describe('shared comments @realtime', () => {
  test('[spec 10.6] Anna comments on Mixed cards; Boris sees it; Move up, Remove, Re-attach and Reset are shared', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { anna, boris } = await openPair(browser);
    await expect(anna.getByText(/stay in this tab/)).toHaveCount(0); // nothing is local in a live room

    await comment(anna, 'mixed_cards', 0.3, 0.6, 'Swap the stat for a quote');
    const pinB = pinOf(boris, 'Thread 1 by Anna');
    await slice(boris, 'mixed_cards').scrollIntoViewIfNeeded();
    await expect(pinB).toBeVisible({ timeout: 15000 });
    await expect(boris.getByRole('article', { name: 'Thread 1 by Anna' })).toContainText(
      'Swap the stat for a quote',
    );
    expect(
      inside((await pinB.boundingBox())!, (await slice(boris, 'mixed_cards').boundingBox())!),
    ).toBe(true);

    // Move up in Anna's tab: both frames re-render with Mixed cards above Hero, the pin inside it.
    await selectByChip(anna, 'mixed_cards');
    await anna.getByRole('button', { name: 'Simulated edit' }).click();
    await anna.getByRole('menuitem', { name: 'Move up' }).click();
    for (const p of [anna, boris]) {
      await expect
        .poll(async () =>
          (
            await preview(p)
              .locator('[data-slice-type]')
              .evaluateAll((els) => els.map((e) => e.getAttribute('data-slice-type')))
          ).slice(0, 3),
        )
        .toEqual(['nav_bar', 'mixed_cards', 'hero']);
      const pin = pinOf(p, 'Thread 1 by Anna');
      await expect
        .poll(async () =>
          inside((await pin.boundingBox())!, (await slice(p, 'mixed_cards').boundingBox())!),
        )
        .toBe(true);
    }

    // Remove: orphaned in both sidebars, no pin anywhere.
    await anna.getByRole('button', { name: 'Simulated edit' }).click();
    await anna.getByRole('menuitem', { name: 'Remove' }).click();
    for (const p of [anna, boris]) {
      await expect(preview(p).locator('[data-slice-type=mixed_cards]')).toHaveCount(0);
      await expect(pinOf(p, 'Thread 1 by Anna')).toHaveCount(0);
      await expect(
        p
          .getByRole('region', { name: 'Orphaned · slice removed' })
          .getByRole('article', { name: 'Thread 1 by Anna' }),
      ).toBeVisible();
    }

    // Reset: Mixed cards and the pin are back in both tabs.
    await anna.getByRole('button', { name: 'Simulated edit' }).click();
    await anna.getByRole('menuitem', { name: 'Reset to published order' }).click();
    for (const p of [anna, boris]) {
      await expect(preview(p).locator('[data-slice-type=mixed_cards]')).toHaveCount(1);
      const pin = pinOf(p, 'Thread 1 by Anna');
      await slice(p, 'mixed_cards').scrollIntoViewIfNeeded();
      await expect(pin).toBeVisible({ timeout: 15000 });
      await expect
        .poll(async () =>
          inside((await pin.boundingBox())!, (await slice(p, 'mixed_cards').boundingBox())!),
        )
        .toBe(true);
      await expect(p.getByRole('region', { name: 'Orphaned · slice removed' })).toHaveCount(0);
    }

    // Remove again, so Boris can re-attach the orphan onto Card grid: Anna sees the pin on Card grid.
    await selectByChip(anna, 'mixed_cards');
    await anna.getByRole('button', { name: 'Simulated edit' }).click();
    await anna.getByRole('menuitem', { name: 'Remove' }).click();
    await expect(boris.getByRole('region', { name: 'Orphaned · slice removed' })).toBeVisible({
      timeout: 15000,
    });
    await boris.getByRole('button', { name: 'Re-attach' }).click();
    await expect(preview(boris).locator('live-review-overlay')).toHaveAttribute(
      'data-mode',
      'comment',
    );
    await slice(boris, 'card_grid').scrollIntoViewIfNeeded();
    const grid = (await slice(boris, 'card_grid').boundingBox())!;
    await boris.mouse.click(grid.x + grid.width / 2, grid.y + grid.height / 2);
    const pinA = pinOf(anna, 'Thread 1 by Anna');
    await slice(anna, 'card_grid').scrollIntoViewIfNeeded();
    await expect(pinA).toBeVisible({ timeout: 15000 });
    await expect
      .poll(async () =>
        inside((await pinA.boundingBox())!, (await slice(anna, 'card_grid').boundingBox())!),
      )
      .toBe(true);
    await expect(anna.getByRole('region', { name: 'Orphaned · slice removed' })).toHaveCount(0);

    // Final Reset: Mixed cards is back in both frames (the thread now lives on Card grid).
    await anna.getByRole('button', { name: 'Simulated edit' }).click();
    await anna.getByRole('menuitem', { name: 'Reset to published order' }).click();
    for (const p of [anna, boris])
      await expect(preview(p).locator('[data-slice-type=mixed_cards]')).toHaveCount(1);
  });

  test('[spec 12.1] a comment near the Hero heading survives a reload and Resolve is shared', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const { anna, boris, url } = await openPair(browser);
    await comment(anna, 'hero', 0.5, 0.12, 'Tighten the headline');
    const pinB = pinOf(boris, 'Thread 1 by Anna');
    await expect(pinB).toBeVisible({ timeout: 15000 });
    expect(inside((await pinB.boundingBox())!, (await slice(boris, 'hero').boundingBox())!)).toBe(
      true,
    );
    await expect(boris.getByRole('article', { name: 'Thread 1 by Anna' })).toContainText(
      'Tighten the headline',
    );

    // Reload Boris: the thread is persisted, not presence.
    await boris.goto(url.toString());
    await expect(boris.getByTestId('hud')).toContainText('collab: live · connected');
    await expect(boris.getByRole('article', { name: 'Thread 1 by Anna' })).toContainText(
      'Tighten the headline',
    );
    await expect(pinOf(boris, 'Thread 1 by Anna')).toBeVisible({ timeout: 15000 });

    // Resolve in Anna's tab → Resolved section in Boris's.
    await anna
      .getByRole('article', { name: 'Thread 1 by Anna' })
      .getByRole('button', { name: 'Resolve' })
      .click();
    await expect(boris.getByText(/^Resolved · 1/)).toBeVisible({ timeout: 15000 });
    await expect(pinOf(boris, 'Thread 1 by Anna')).toHaveAttribute('data-resolved', 'true');
  });
});
