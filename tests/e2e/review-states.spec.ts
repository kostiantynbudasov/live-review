import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  ellipsisFits,
  inside,
  openRoom,
  preview,
  REVIEW,
  SITE,
  slice,
  textOverflow,
  waitForSettled,
} from './helpers';

/**
 * What a person would see of the preview pane at the current window size: how far the pane could
 * scroll (overflow beyond 1 px, and where a programmatic scroll lands), the page's own size, and
 * whether the scaled frame sits inside the pane, centred.
 */
function paneLayout(page: Page) {
  return page.getByTestId('preview-frame').evaluate((frame) => {
    const pane = frame.closest('.pane') as HTMLElement;
    pane.scrollLeft = 200;
    pane.scrollTop = 200;
    const scrolledTo = { left: pane.scrollLeft, top: pane.scrollTop };
    pane.scrollLeft = 0;
    pane.scrollTop = 0;
    const p = pane.getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    const doc = document.documentElement;
    return {
      paneOverflow: {
        x: Math.max(0, pane.scrollWidth - pane.clientWidth - 1),
        y: Math.max(0, pane.scrollHeight - pane.clientHeight - 1),
      },
      scrolledTo,
      page: `${doc.scrollWidth}×${doc.scrollHeight}`,
      // inside the part of the pane the window shows
      frameInsidePane:
        f.left >= Math.max(p.left, 0) - 1 &&
        f.top >= Math.max(p.top, 0) - 1 &&
        f.right <= Math.min(p.right, innerWidth) + 1 &&
        f.bottom <= Math.min(p.bottom, innerHeight) + 1,
      frameCentred: Math.abs(f.left + f.width / 2 - (p.left + p.width / 2)) <= 1,
    };
  });
}

test.describe('review app states (SPEC §12.1)', () => {
  test('[spec 12.1] connecting, then connected with a HUD row per slice', async ({ page }) => {
    await openRoom(page);
    const rows = page.getByTestId('hud-slice');
    await expect(rows).toHaveCount(8);
    await expect(rows.filter({ hasText: 'split_feature' })).toContainText('markers');
    await expect(rows.filter({ hasText: 'nav_bar' })).toContainText('sticky');
    await expect(page.getByTestId('hud')).toContainText('settled: true');
    await expect(
      page.getByText('No comments on this page. Press C and click a slice.'),
    ).toBeVisible();
  });

  test('[spec 12.2] a HUD row selects its slice: 2 px outline in the iframe, Simulated edit enabled', async ({
    page,
  }) => {
    await openRoom(page);
    await waitForSettled(page);
    await expect(
      preview(page).locator('live-review-overlay [data-lr=highlight][data-kind=selected]'),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Select card_grid' }).click();
    const selected = preview(page).locator(
      'live-review-overlay [data-lr=highlight][data-kind=selected]',
    );
    await expect(selected).toBeVisible();
    // The selection also scrolls to the slice (smooth); poll until both boxes are read at rest.
    await expect
      .poll(async () => {
        const [outline, box] = await Promise.all([
          selected.boundingBox(),
          slice(page, 'card_grid').boundingBox(),
        ]);
        return outline !== null && box !== null && inside(outline, box, 4);
      })
      .toBe(true);
    await page.getByRole('button', { name: 'Simulated edit' }).click();
    await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeEnabled();
  });

  test('[spec 12.1] a page that refuses to be framed shows the Blocked state, whose card scrolls inside itself in a short window while the frame outside it keeps the pointer', async ({
    page,
  }) => {
    await page.goto(`${REVIEW}/`);
    const href = await page.getByRole('link', { name: 'Open as Anna' }).getAttribute('href');
    // Route the site's root to /blocked so the iframe loads a frame-ancestors 'none' page.
    await page.route(`${SITE}/`, (route) =>
      route.fulfill({ status: 302, headers: { location: `${SITE}/blocked` } }),
    );
    await page.goto(new URL(href!, REVIEW).toString());
    await expect(page.getByRole('status')).toHaveText('Connecting to the site…');
    await expect(page.getByRole('alert')).toContainText("The site can't be reviewed here.", {
      timeout: 9000,
    });
    // In a short window the message card scrolls inside itself: its heading is readable at rest, a
    // wheel over the pane outside the card reaches the frame and leaves the card alone, and the link
    // is reached by the wheel over the card and by focus.
    await page.setViewportSize({ width: 1440, height: 240 });
    const pane = page.locator('.pane');
    const heading = page.getByRole('alert');
    const card = heading.locator('..');
    const link = page.getByRole('link', { name: 'Open the site in a new tab' });
    const inPane = async (l: typeof link) =>
      inside((await l.boundingBox())!, (await pane.boundingBox())!, 0);
    await expect.poll(() => inPane(heading)).toBe(true);
    expect(await inPane(link)).toBe(false);
    const p = (await pane.boundingBox())!;
    const c = (await card.boundingBox())!;
    const outside = { x: p.x + 12, y: p.y + p.height / 2 };
    expect(outside.x).toBeLessThan(c.x);
    expect(
      await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('data-testid'),
        outside,
      ),
    ).toBe('preview-frame');
    await page.mouse.move(outside.x, outside.y);
    await page.mouse.wheel(0, 1000);
    await page.waitForTimeout(300);
    expect(await inPane(heading)).toBe(true);
    expect(await inPane(link)).toBe(false);
    await page.mouse.move(c.x + c.width / 2, p.y + p.height / 2);
    await page.mouse.wheel(0, 1000);
    await expect.poll(() => inPane(link)).toBe(true);
    await card.evaluate((el) => el.scrollTo(0, 0));
    await expect.poll(() => inPane(heading)).toBe(true);
    await link.focus();
    await expect.poll(() => inPane(link)).toBe(true);
  });

  test('[spec 8.2] an overlay announcing an unsupported protocol gets no ack and the Unsupported state', async ({
    page,
  }) => {
    await openRoom(page);
    await page.evaluate((site) => {
      // Stand in for a newer overlay: a ready with protocol 2 from the frame's window itself.
      const frame = document.querySelector('[data-testid=preview-frame]') as HTMLIFrameElement;
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: site,
          source: frame.contentWindow,
          data: { type: 'lr:ready', protocol: 2, build: 'future', href: `${site}/` },
        }),
      );
    }, SITE);
    await expect(page.getByRole('alert')).toContainText(
      "Overlay v2 isn't supported by this review app",
    );
  });

  test('[spec 9.4] the device switcher scales the iframe and the pin keeps its on-screen size', async ({
    page,
  }) => {
    await openRoom(page);
    await page.getByRole('button', { name: 'Comment mode' }).click();
    const hero = preview(page).locator('[data-slice-type=hero]');
    const box = (await hero.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.getByRole('textbox', { name: 'Comment' }).fill('Scale me');
    await page.getByRole('button', { name: 'Send' }).click();
    const pin = preview(page).locator('live-review-overlay [data-lr=pin]');
    const desktop = (await pin.boundingBox())!;
    expect(desktop.width).toBeGreaterThan(26);
    await page.setViewportSize({ width: 1100, height: 900 }); // pane narrower than 1440: the frame is scaled to ~0.53
    const frame = page.getByTestId('preview-frame');
    await expect.poll(async () => (await frame.boundingBox())!.width).toBeLessThan(800);
    // Playwright reports on-screen boxes: the pin must keep its on-screen width although the frame shrank.
    await expect
      .poll(async () => (await pin.boundingBox())!.width)
      .toBeGreaterThan(desktop.width * 0.85);
    await page.getByLabel(/Mobile/).check({ force: true });
    await expect
      .poll(
        async () => (await preview(page).locator('[data-slice-type=hero]').boundingBox())!.width,
      )
      .toBeLessThan(400);
    await expect
      .poll(async () => (await pin.boundingBox())!.width)
      .toBeGreaterThan(desktop.width * 0.85);
  });

  test('[spec 12.1] the room id is whole, to the sub-pixel, in local mode in a window 1024 px or wider, and its title holds the full id', async ({
    page,
  }) => {
    // An ordinary id and the widest valid one (SPEC §11.1: 16 base32 characters).
    for (const roomId of ['lr-demo:abcdefgh23456ijk', `lr-demo:${'m'.repeat(16)}`]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${REVIEW}/r/${encodeURIComponent(roomId)}?as=anna&lr-debug=1`);
      await expect(page.getByTestId('hud')).toContainText('bridge: connected');
      await expect(page.getByText(/^Local mode/)).toBeVisible();
      const heading = page.getByRole('heading', { name: roomId, exact: true });
      // A cut id stays readable on hover.
      await expect(heading).toHaveAttribute('title', roomId);
      for (const size of [
        { width: 1440, height: 900 },
        { width: 1280, height: 800 },
        { width: 1024, height: 768 },
      ]) {
        await page.setViewportSize(size);
        await expect
          .poll(() => textOverflow(heading), {
            message: `${roomId} cut at ${size.width}×${size.height}`,
          })
          .toBe(0);
        expect(
          await page.evaluate(
            () =>
              `${document.documentElement.scrollWidth}×${document.documentElement.scrollHeight}`,
          ),
        ).toBe(`${size.width}×${size.height}`);
      }
    }
  });

  test('[spec 12.1] the local-mode note gives way: one line inside the top bar at every width, cut with an ellipsis, its full text in its title', async ({
    page,
  }) => {
    const text = 'Local mode — presence and shared comments need a Liveblocks key';
    for (const roomId of ['lr-demo:abcdefgh23456ijk', `lr-demo:${'m'.repeat(16)}`]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${REVIEW}/r/${encodeURIComponent(roomId)}?as=anna&lr-debug=1`);
      await expect(page.getByTestId('hud')).toContainText('bridge: connected');
      const note = page.getByText(text, { exact: true });
      // A cut note stays readable on hover.
      await expect(note).toHaveAttribute('title', new RegExp(`^${text}`));
      for (const size of [
        { width: 1440, height: 900 },
        { width: 1280, height: 800 },
        { width: 1024, height: 768 },
        { width: 900, height: 700 },
        { width: 760, height: 700 },
      ]) {
        await page.setViewportSize(size);
        await expect
          .poll(
            () =>
              note.evaluate((el) => {
                const range = document.createRange();
                range.selectNodeContents(el);
                const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
                const n = el.getBoundingClientRect();
                const bar = el.closest('.topbar')!.getBoundingClientRect();
                const cs = getComputedStyle(el);
                return {
                  lines: lines.size,
                  insideBar:
                    n.top >= bar.top &&
                    n.bottom <= bar.bottom &&
                    n.left >= bar.left &&
                    n.right <= bar.right,
                  // an ellipsis is painted only where the overflow is clipped
                  cut: `${cs.overflowX} ${cs.textOverflow}`,
                };
              }),
            { message: `${roomId} note at ${size.width}×${size.height}` },
          )
          .toEqual({ lines: 1, insideBar: true, cut: 'hidden ellipsis' });
        // …and the ellipsis is drawn, not clipped letters: the cut note keeps room for "…".
        expect(await ellipsisFits(note), `${roomId} ellipsis at ${size.width}×${size.height}`).toBe(
          true,
        );
      }
      // With room to spare the note is whole, and the controls keep to the right end of the bar.
      await page.setViewportSize({ width: 1920, height: 1080 });
      await expect.poll(() => textOverflow(note), { message: `${roomId} note at 1920` }).toBe(0);
      await expect
        .poll(() =>
          page.locator('.topbar').evaluate((bar) => {
            const last = bar.lastElementChild!.getBoundingClientRect().right;
            return Math.round(bar.getBoundingClientRect().right - last);
          }),
        )
        .toBe(16);
    }
  });

  test('[spec 12.1] the pane itself never scrolls: a scaled-down frame fits it, centred, on every device, and the page does not scroll down to a 760 px window', async ({
    page,
  }) => {
    // The widest valid room id (SPEC §11.1: 16 base32 characters), so the top bar is at its widest.
    const roomId = `lr-demo:${'m'.repeat(16)}`;
    await page.goto(`${REVIEW}/r/${encodeURIComponent(roomId)}?as=anna&lr-debug=1`);
    await expect(page.getByTestId('hud')).toContainText('bridge: connected');
    await waitForSettled(page);
    for (const size of [
      { width: 1440, height: 900 },
      { width: 900, height: 700 },
      { width: 760, height: 700 },
    ]) {
      await page.setViewportSize(size);
      for (const device of [/^Desktop/, /^Tablet/, /^Mobile/]) {
        await page.getByLabel(device).check({ force: true });
        await expect
          .poll(() => paneLayout(page), { message: `${size.width}×${size.height} ${device}` })
          .toEqual({
            paneOverflow: { x: 0, y: 0 },
            scrolledTo: { left: 0, top: 0 },
            page: `${size.width}×${size.height}`,
            frameInsidePane: true,
            frameCentred: true,
          });
      }
      // Desktop 1440 is scaled down in every window (scale < 1), which is what made the pane overflow.
      await page.getByLabel(/^Desktop/).check({ force: true });
      await expect
        .poll(async () => (await page.getByTestId('preview-frame').boundingBox())!.width)
        .toBeLessThan(1440);
    }
  });

  test('[spec 11.7] the room says which mode it is in: local without a key', async ({ page }) => {
    await openRoom(page); // forced local
    await expect(
      page.getByText('Local mode — presence and shared comments need a Liveblocks key'),
    ).toBeVisible();
    await expect(page.getByTestId('hud')).toContainText('collab: local');
    // The live side of this criterion is asserted in collaboration.spec.ts (@realtime), which cleans up its room.
  });

  test('[spec 12.1] an expired room (auth 410) shows "This demo room expired" and a way out', async ({
    page,
  }) => {
    await page.route('**/api/liveblocks-auth', (route) =>
      route.fulfill({
        status: 410,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'expired' }),
      }),
    );
    await page.goto(`${REVIEW}/`);
    const href = await page.getByRole('link', { name: 'Open as Anna' }).getAttribute('href');
    await page.goto(new URL(href!, REVIEW).toString());
    await expect(page.getByRole('alert')).toHaveText('This demo room expired');
    await expect(page.getByRole('link', { name: 'Start a new room' })).toHaveAttribute('href', '/');
  });

  test('[spec 4.3] presence wiring without a key: a peer on Mixed cards reaches the overlay as an "Anna" cursor and a dashed outline, and the pointer is published as presence @dev', async ({
    page,
  }) => {
    await openRoom(page, 'boris', '&lr-fake-peer=mixed_cards');
    await waitForSettled(page);
    await slice(page, 'mixed_cards').scrollIntoViewIfNeeded();
    const peer = preview(page).locator('live-review-overlay [data-lr=peer]', { hasText: 'Anna' });
    await expect(peer).toBeVisible();
    // The overlay re-measures on the frame after the scroll: poll until the arrow sits inside the box.
    await expect
      .poll(async () => {
        const mixed = (await slice(page, 'mixed_cards').boundingBox())!;
        const arrow = (await peer.boundingBox())!;
        return (
          arrow.x > mixed.x &&
          arrow.x < mixed.x + mixed.width &&
          arrow.y > mixed.y &&
          arrow.y < mixed.y + mixed.height
        );
      })
      .toBe(true);
    const outline = preview(page).locator(
      'live-review-overlay [data-lr=highlight][data-kind=peer]',
    );
    await expect(outline.locator('[data-lr=chip]')).toHaveText('Anna');
    await expect(page.getByLabel('People here')).toHaveCount(1); // the avatar list exists; the fake peer is not a connection
    await expect(page.getByTestId('hud')).toContainText('1 peers');
    // Pointer → presence: hovering the (on-screen) Mixed cards publishes a slice cursor. Key-free
    // specs always run in local mode (fixtures.ts), where the HUD shows the recorded cursor; in a
    // live room collaboration.spec.ts proves it.
    const mixed = (await slice(page, 'mixed_cards').boundingBox())!;
    await page.mouse.move(mixed.x + mixed.width / 2, mixed.y + 40);
    await expect(page.getByTestId('hud')).toContainText('presence cursor@mixed_cards');
  });
});
