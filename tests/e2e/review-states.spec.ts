import { expect, test } from './fixtures';
import { inside, openRoom, preview, REVIEW, SITE, slice, waitForSettled } from './helpers';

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

  test('[spec 12.1] a page that refuses to be framed shows the Blocked state', async ({ page }) => {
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
