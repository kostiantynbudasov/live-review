import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import {
  deleteRooms,
  hideSiteFrames,
  openRoom,
  preview,
  showSiteFrame,
  waitForSettled,
} from './helpers';

// The "•" on the Simulated edit button says the page shows an order other than the published one
// (SPEC §7.6). It must survive the server re-render that the edit itself causes.

// Each @realtime test's room is deleted afterwards (SPEC §13.3): the suite's own rooms only.
const rooms: string[] = [];
test.afterEach(() => deleteRooms(rooms));

function editButton(page: Page) {
  return page.getByRole('button', { name: /^Simulated edit( •)?$/ });
}

async function edit(
  page: Page,
  item: 'Move up' | 'Move down' | 'Remove' | 'Reset to published order',
) {
  await editButton(page).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** The slice types the site renders now, top to bottom, once its URL query matches `search`. */
async function renderedAfter(page: Page, search: RegExp) {
  await expect
    .poll(() =>
      preview(page)
        .locator('body')
        .evaluate(() => location.search),
    )
    .toMatch(search);
  return preview(page)
    .locator('[data-slice-type]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-slice-type')));
}

async function selectMixedCards(page: Page) {
  await page.getByRole('button', { name: 'Select mixed_cards' }).click();
}

test.describe('Simulated edit marker (SPEC §7.6)', () => {
  test('[spec 7.6] after Move up the site re-renders and the button still reads "Simulated edit •"; Move down back drops the dot', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await expect(editButton(page)).toHaveText('Simulated edit');
    await selectMixedCards(page);
    await edit(page, 'Move up');

    await expect
      .poll(async () => (await renderedAfter(page, /order=/)).slice(0, 3))
      .toEqual(['nav_bar', 'mixed_cards', 'hero']);
    await waitForSettled(page);
    await expect(editButton(page)).toHaveText('Simulated edit •');

    // Back to the published order: no dot, although an order is still stored.
    await edit(page, 'Move down');
    await expect
      .poll(async () => (await renderedAfter(page, /order=/)).slice(0, 3))
      .toEqual(['nav_bar', 'hero', 'mixed_cards']);
    await waitForSettled(page);
    await expect(editButton(page)).toHaveText('Simulated edit');
  });

  test('[spec 7.6] after Remove the slice is gone from the site and the button still reads "Simulated edit •"', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await selectMixedCards(page);
    await edit(page, 'Remove');

    await expect
      .poll(async () => (await renderedAfter(page, /order=/)).includes('mixed_cards'))
      .toBe(false);
    await waitForSettled(page);
    await expect(editButton(page)).toHaveText('Simulated edit •');
  });

  test('[spec 7.6] Reset to published order: the site renders the published order and the dot goes', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await selectMixedCards(page);
    await edit(page, 'Move up');
    await expect
      .poll(async () => (await renderedAfter(page, /order=/)).slice(0, 3))
      .toEqual(['nav_bar', 'mixed_cards', 'hero']);
    await expect(editButton(page)).toHaveText('Simulated edit •');

    await edit(page, 'Reset to published order');
    await expect
      .poll(async () => (await renderedAfter(page, /^$/)).slice(0, 3))
      .toEqual(['nav_bar', 'hero', 'mixed_cards']);
    await waitForSettled(page);
    await expect(editButton(page)).toHaveText('Simulated edit');
  });
});

/** Waits until the room is live and the stored order is loaded (the menu is enabled). */
async function live(page: Page) {
  await expect(page.getByTestId('hud')).toContainText('bridge: connected');
  await expect(page.getByTestId('hud')).toContainText('collab: live · connected');
  await expect(editButton(page)).toBeEnabled();
}

/** Anna opens a live room, removes Mixed cards and sees the dot; returns the room URL. */
async function annaRemovesMixedCards(page: Page) {
  const url = await openRoom(page);
  rooms.push(decodeURIComponent(url.pathname.split('/').pop()!));
  await live(page);
  await waitForSettled(page);
  await selectMixedCards(page);
  await edit(page, 'Remove');
  await expect
    .poll(async () => (await renderedAfter(page, /order=/)).includes('mixed_cards'))
    .toBe(false);
  await expect(editButton(page)).toHaveText('Simulated edit •');
  return url;
}

/**
 * A frame that loads hidden reports no slice list; before A38's hold-back, the stored order was
 * applied in the meantime and the first list it reported already carried `?order`. One second is
 * ample for that server re-render locally (tens of ms, ADR-003); the fixed code never starts it.
 */
async function whileHidden(page: Page) {
  await live(page);
  await page.waitForTimeout(1000);
  await showSiteFrame(page);
}

test.describe('Simulated edit marker in a tab that loads later @realtime', () => {
  test('[spec 7.6] after Remove and a reload of the tab, with the frame loading hidden, the stored order is re-applied and the button reads "Simulated edit •"', async ({
    page,
  }) => {
    await annaRemovesMixedCards(page);
    await hideSiteFrames(page.context());
    await page.reload();
    await whileHidden(page);
    await expect
      .poll(async () => (await renderedAfter(page, /order=/)).includes('mixed_cards'))
      .toBe(false);
    await waitForSettled(page);
    await expect(editButton(page)).toHaveText('Simulated edit •');
  });

  test('[spec 7.6] Boris opens the room in a background tab after Anna removed Mixed cards: once visible his frame shows her order and his button reads "Simulated edit •"', async ({
    page,
    browser,
  }) => {
    const url = await annaRemovesMixedCards(page);
    const context = await browser.newContext();
    await hideSiteFrames(context);
    const boris = await context.newPage();
    url.searchParams.set('as', 'boris');
    await boris.goto(url.toString());
    await whileHidden(boris);
    await expect
      .poll(async () => (await renderedAfter(boris, /order=/)).includes('mixed_cards'))
      .toBe(false);
    await waitForSettled(boris);
    await expect(editButton(boris)).toHaveText('Simulated edit •');
    await context.close();
  });
});
