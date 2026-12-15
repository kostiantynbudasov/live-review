import {
  expect,
  type Browser,
  type BrowserContext,
  type FrameLocator,
  type Locator,
  type Page,
} from '@playwright/test';

// playwright.config.ts sets both for `pnpm e2e:build` (production builds on other ports).
export const REVIEW = process.env.REVIEW_ORIGIN ?? 'http://127.0.0.1:5173';
export const SITE = process.env.SITE_ORIGIN ?? 'http://localhost:3000';

/**
 * Opens a fresh room as `as`, with the debug HUD on, and waits for the handshake. In a key-free
 * spec the room runs in local mode: `fixtures.ts` answers the auth probe 503 for every test that
 * is not tagged `@realtime` (SPEC §13.3).
 */
export async function openRoom(page: Page, as: 'anna' | 'boris' = 'anna', extra = '') {
  await page.goto(`${REVIEW}/`);
  const href = await page.getByRole('link', { name: 'Open as Anna' }).getAttribute('href');
  const url = new URL(href!, REVIEW);
  url.searchParams.set('as', as);
  url.searchParams.set('lr-debug', '1');
  await page.goto(url.toString() + extra);
  await expect(page.getByTestId('hud')).toContainText('bridge: connected');
  return url;
}

/**
 * Anna and Boris in two browser contexts, one live room (`@realtime` only: real Liveblocks,
 * presence; SPEC §13.2). The room id goes into `rooms` so the spec can delete it afterwards.
 */
export async function openPair(browser: Browser, rooms: string[]) {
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
    await expect(p.getByTestId('hud')).toContainText('bridge: connected');
    await expect(p.getByTestId('hud')).toContainText('collab: live · connected');
    await waitForSettled(p);
  }
  const roomId = decodeURIComponent(url.pathname.split('/').pop()!);
  rooms.push(roomId);
  return { anna, boris, roomId };
}

export function preview(page: Page): FrameLocator {
  return page.frameLocator('[data-testid=preview-frame]');
}

export function overlay(page: Page) {
  return preview(page).locator('live-review-overlay');
}

export function slice(page: Page, type: string) {
  return preview(page).locator(`[data-slice-type="${type}"]`).first();
}

export async function waitForSettled(page: Page) {
  await expect(page.getByTestId('hud')).toContainText('settled: true');
}

export function inside(
  inner: { x: number; y: number; width: number; height: number },
  outer: { x: number; y: number; width: number; height: number },
  tolerance = 2,
) {
  return (
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    inner.x + inner.width <= outer.x + outer.width + tolerance &&
    inner.y + inner.height <= outer.y + outer.height + tolerance
  );
}

/**
 * How far an element's text overflows its content box, in fractional pixels (0 when it fits).
 * `scrollWidth`/`clientWidth` are rounded and miss the fraction of a pixel that is enough for the
 * browser to paint a `text-overflow` ellipsis.
 */
export function textOverflow(locator: Locator) {
  return locator.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const cs = getComputedStyle(el);
    const box =
      el.getBoundingClientRect().width -
      ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth']
        .map((k) => parseFloat(cs[k as 'paddingLeft']))
        .reduce((a, b) => a + b, 0);
    return Math.max(0, range.getBoundingClientRect().width - box);
  });
}

/**
 * Whether a cut text can show its ellipsis: true when the text fits, or when the content box is at
 * least as wide as "…" in the element's own font. A computed `text-overflow: ellipsis` holds even
 * when the box is too narrow for one, and the browser then shows clipped letters instead.
 */
export function ellipsisFits(locator: Locator) {
  return locator.evaluate((el) => {
    const cs = getComputedStyle(el);
    const box =
      el.getBoundingClientRect().width -
      ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth']
        .map((k) => parseFloat(cs[k as 'paddingLeft']))
        .reduce((a, b) => a + b, 0);
    const range = document.createRange();
    range.selectNodeContents(el);
    if (range.getBoundingClientRect().width <= box) return true;
    const probe = document.createElement('span');
    probe.textContent = '…';
    probe.style.font = cs.font;
    probe.style.letterSpacing = cs.letterSpacing;
    probe.style.position = 'absolute';
    probe.style.whiteSpace = 'nowrap';
    document.body.append(probe);
    const ellipsis = probe.getBoundingClientRect().width;
    probe.remove();
    return box >= ellipsis;
  });
}

/** Enters comment mode and clicks at a point inside a slice; returns the click point. */
export async function placePin(page: Page, type: string, dx = 0.5, dy = 0.5) {
  await page.getByRole('button', { name: 'Comment mode' }).click();
  await expect(page.getByRole('button', { name: 'Comment mode' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(overlay(page)).toHaveAttribute('data-mode', 'comment');
  await slice(page, type).scrollIntoViewIfNeeded();
  await page.waitForTimeout(150); // one measure frame after the scroll
  const box = (await slice(page, type).boundingBox())!;
  const point = { x: box.x + box.width * dx, y: box.y + box.height * dy };
  await page.mouse.click(point.x, point.y);
  return point;
}

/**
 * A tab loaded in the background: from now on, every document of the site's origin in `context`
 * reports `visibilityState: 'hidden'`, so the overlay schedules no frame (SPEC §9.8) and reports no
 * `lr:slices`, while the handshake still completes. `showSiteFrame` makes the frame visible.
 */
export async function hideSiteFrames(context: BrowserContext) {
  await context.addInitScript((site) => {
    if (location.origin !== site) return;
    let hidden = true;
    Object.defineProperty(Document.prototype, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    });
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => hidden });
    Object.assign(window, {
      lrShowFrame: () => {
        hidden = false;
        document.dispatchEvent(new Event('visibilitychange'));
      },
    });
  }, new URL(SITE).origin);
}

export async function showSiteFrame(page: Page) {
  await preview(page)
    .locator('body')
    .evaluate(() => (window as unknown as { lrShowFrame(): void }).lrShowFrame());
}

/**
 * The review app's own tab, hidden on demand: from now on, every document of the review origin in
 * `context` reports the visibility `setReviewTabHidden` last set (visible at first), and each change
 * fires `visibilitychange`, as switching browser tabs does. The site's frame is not affected.
 */
export async function controlReviewVisibility(context: BrowserContext) {
  await context.addInitScript((review) => {
    if (location.origin !== review) return;
    let hidden = false;
    Object.defineProperty(Document.prototype, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    });
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => hidden });
    Object.assign(window, {
      lrSetHidden: (value: boolean) => {
        hidden = value;
        document.dispatchEvent(new Event('visibilitychange'));
      },
    });
  }, new URL(REVIEW).origin);
}

export async function setReviewTabHidden(page: Page, hidden: boolean) {
  await page.evaluate(
    (value) => (window as unknown as { lrSetHidden(h: boolean): void }).lrSetHidden(value),
    hidden,
  );
}

/** Deletes the suite's own Liveblocks rooms (SPEC §13.3); a no-op without the key. */
export async function deleteRooms(ids: string[]) {
  const secret = process.env.LIVEBLOCKS_SECRET_KEY;
  if (!secret) return;
  // The REST API directly: @liveblocks/node belongs to apps/review and is not resolvable from the root.
  for (const id of ids.splice(0)) {
    await fetch(`https://api.liveblocks.io/v2/rooms/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${secret}` },
    }).catch(() => {});
  }
}
