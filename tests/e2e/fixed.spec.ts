import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import {
  deleteRooms,
  inside,
  openPair,
  openRoom,
  overlay,
  placePin,
  preview,
  slice,
  waitForSettled,
} from './helpers';

// The `/promo` page (SPEC §9.6): a sticky nav at the top, flow slices, and `promo_bar` fixed
// to the bottom of the viewport. Key-free specs run in local mode; the presence spec is
// `@realtime` and creates no comment.

/** Follows the homepage's "Promo" link inside the frame and waits for the page to settle. */
async function goToPromo(page: Page) {
  await waitForSettled(page);
  const link = preview(page).getByRole('link', { name: 'Promo' });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByRole('heading', { name: 'Threads · /promo' })).toBeVisible();
  await waitForSettled(page);
}

function hudRow(page: Page, type: string) {
  return page.getByTestId('hud-slice').filter({ hasText: type });
}

async function scrollFrameTo(page: Page, y: number) {
  const reached = await preview(page)
    .locator('body')
    .evaluate((_, top) => {
      window.scrollTo(0, top);
      return window.scrollY;
    }, y);
  expect(reached).toBe(y); // the page is tall enough for the scroll the criterion asks for
  await page.waitForTimeout(300);
}

type Box = { x: number; y: number; width: number; height: number };
const sameBox = (a: Box | null, b: Box | null, tolerance = 2) =>
  a !== null &&
  b !== null &&
  Math.abs(a.x - b.x) <= tolerance &&
  Math.abs(a.y - b.y) <= tolerance &&
  Math.abs(a.width - b.width) <= tolerance &&
  Math.abs(a.height - b.height) <= tolerance;

test.describe('a bar fixed to the bottom of the viewport (SPEC §9.6)', () => {
  test('[spec 9.6] the hover outline of promo_bar matches its box at scrollY 0 and after scrolling 2000 px; the HUD says fixed', async ({
    page,
  }) => {
    await openRoom(page);
    await goToPromo(page);
    await expect(hudRow(page, 'promo_bar')).toContainText('fixed');
    const bar = slice(page, 'promo_bar');
    const outline = overlay(page).locator('[data-lr=highlight][data-kind=hover]');
    await scrollFrameTo(page, 0);
    const atTop = (await bar.boundingBox())!;
    for (const y of [0, 2000]) {
      await scrollFrameTo(page, y);
      const box = (await bar.boundingBox())!;
      // The bar itself does not move with the page: the same box as at scrollY 0.
      expect(sameBox(box, atTop)).toBe(true);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(outline.locator('[data-lr=chip]')).toHaveText('Promo bar · 8');
      await expect.poll(async () => sameBox(await outline.boundingBox(), box)).toBe(true);
    }
  });

  test('[spec 9.6] a pin placed on the bar stays inside the bar after scrolling 2000 px (local mode)', async ({
    page,
  }) => {
    await openRoom(page);
    await goToPromo(page);
    await placePin(page, 'promo_bar', 0.8, 0.5);
    await page.getByRole('textbox', { name: 'Comment' }).fill('On the promo bar');
    await page.getByRole('button', { name: 'Send' }).click();
    const pin = overlay(page).locator('[data-lr=pin][aria-label="Thread 1 by Anna"]');
    const bar = slice(page, 'promo_bar');
    await expect(pin).toBeVisible();
    expect(inside((await pin.boundingBox())!, (await bar.boundingBox())!)).toBe(true);
    await scrollFrameTo(page, 2000);
    await expect
      .poll(async () => inside((await pin.boundingBox())!, (await bar.boundingBox())!))
      .toBe(true);
  });

  test('[spec 9.6] a pin of a flow slice scrolled under the bottom bar is clipped, as one under the sticky header is', async ({
    page,
  }) => {
    await openRoom(page);
    await goToPromo(page);
    await placePin(page, 'card_grid', 0.5, 0.3);
    await page.getByRole('textbox', { name: 'Comment' }).fill('Under the bar soon');
    await page.getByRole('button', { name: 'Send' }).click();
    const pin = overlay(page).locator('[data-lr=pin][aria-label="Thread 1 by Anna"]');
    await expect(pin).toBeVisible();
    await page.mouse.move(5, 5); // off the frame: no hover chip anywhere near the bar
    const probePin = () =>
      pin.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const b = document.querySelector('[data-slice-type=promo_bar]')!.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        return {
          underBar: y > b.top && y < b.bottom,
          hit: document
            .elementsFromPoint(x, y)
            .some((n) => n === el || (n.shadowRoot?.elementsFromPoint(x, y) ?? []).includes(el)),
        };
      });
    // Control: away from the bar the probe does reach the pin.
    expect(await probePin()).toEqual({ underBar: false, hit: true });
    // Scroll the page up until the pin's centre sits in the middle of the bar.
    await preview(page)
      .locator('body')
      .evaluate(() => {
        const host = document.querySelector('live-review-overlay')!.shadowRoot!;
        const p = host.querySelector('[data-lr=pin]')!.getBoundingClientRect();
        const b = document.querySelector('[data-slice-type=promo_bar]')!.getBoundingClientRect();
        window.scrollBy(0, p.top + p.height / 2 - (b.top + b.height / 2));
      });
    await page.waitForTimeout(300);
    const probe = await probePin();
    expect(probe.underBar).toBe(true); // the scroll put the pin where the bar covers its slice
    expect(probe.hit).toBe(false); // clipped by the flow layer's clip-path, not drawn over the bar
  });

  test('[spec 6.4] at the end of /promo the last slice ends above the bar, at Desktop 1440 and at Mobile 390', async ({
    page,
  }) => {
    await openRoom(page);
    await goToPromo(page);
    for (const device of [null, /Mobile/]) {
      if (device) await page.getByLabel(device).check({ force: true });
      await preview(page)
        .locator('body')
        .evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(300);
      const last = (await slice(page, 'resource_links').boundingBox())!;
      const bar = (await slice(page, 'promo_bar').boundingBox())!;
      expect(last.y + last.height).toBeLessThanOrEqual(bar.y + 1);
    }
  });
});

test.describe('presence on the fixed bar @realtime', () => {
  const rooms: string[] = [];
  test.afterEach(() => deleteRooms(rooms));

  test('[spec 4.3] Anna hovers the promo bar → Boris sees the "Anna" cursor inside the bar, at Desktop 1440 and at Mobile 390', async ({
    browser,
  }) => {
    const { anna, boris } = await openPair(browser, rooms);
    await goToPromo(anna);
    await goToPromo(boris);
    const peer = overlay(boris).locator('[data-lr=peer]', { hasText: 'Anna' });
    const hoverBar = async () => {
      const box = (await slice(anna, 'promo_bar').boundingBox())!;
      await anna.mouse.move(box.x + box.width / 2 - 7, box.y + box.height / 2);
      await anna.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    const tipInsideBar = async () => {
      const tip = (await peer.boundingBox())!;
      return inside(
        { x: tip.x, y: tip.y, width: 0, height: 0 },
        (await slice(boris, 'promo_bar').boundingBox())!,
      );
    };
    // Anna scrolled so that card_grid lies under the bar, Boris at the top: the cursor is anchored
    // to the bar on top, not to the flow slice under it, and a fixed anchor does not depend on scroll.
    const under = await preview(anna)
      .locator('body')
      .evaluate(() => {
        const grid = document.querySelector('[data-slice-type=card_grid]')!.getBoundingClientRect();
        const bar = document.querySelector('[data-slice-type=promo_bar]')!.getBoundingClientRect();
        window.scrollBy(0, grid.top + grid.height / 2 - (bar.top + bar.height / 2));
        return window.scrollY;
      });
    expect(under).toBeGreaterThan(0);
    await anna.waitForTimeout(300);
    await hoverBar();
    await expect(peer).toBeVisible();
    await expect.poll(tipInsideBar).toBe(true);
    await boris.getByLabel(/Mobile/).check({ force: true });
    await hoverBar();
    await expect.poll(tipInsideBar).toBe(true);
  });
});
