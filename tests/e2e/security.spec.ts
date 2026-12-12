import { expect, test } from './fixtures';
import { openRoom, preview, REVIEW, SITE } from './helpers';

test.describe('security of the seam (SPEC §8.1, §13.2)', () => {
  // Only the production build serves vercel.json's `frame-ancestors` (serve-review-build.mjs); the
  // Vite dev server sends no CSP, so this runs in `pnpm e2e:build` alone. The smoke checks production.
  test('[spec 14.2] a page on another origin cannot frame the review app, landing or room @build', async ({
    page,
    request,
  }) => {
    const paths = { landing: '/', room: '/r/lr-demo:abcdefghijklmnop' };
    const refused: string[] = [];
    page.on('requestfailed', (r) => {
      if (r.failure()?.errorText === 'net::ERR_BLOCKED_BY_RESPONSE') {
        refused.push(new URL(r.url()).pathname);
      }
    });
    await page.route('http://evil.localhost:4000/', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: Object.entries(paths)
          .map(
            ([id, path]) =>
              `<iframe id="${id}" src="${REVIEW}${path}" width="900" height="600"></iframe>`,
          )
          .join(''),
      }),
    );
    // Chromium's Local Network Access check refuses a frame from this page to 127.0.0.1 before any
    // CSP is read. Passing the two documents through Playwright keeps the review app's own response
    // and headers and skips that check, as the foreign-parent spec below does for the site.
    await page.route(
      (url) => url.origin === REVIEW && Object.values(paths).includes(url.pathname),
      async (route) => route.fulfill({ response: await route.fetch() }),
    );
    await page.goto('http://evil.localhost:4000/');
    // A refused frame shows Chromium's error page instead of the app.
    for (const id of Object.keys(paths)) {
      const frameUrl = async () =>
        (await (await page.locator(`#${id}`).elementHandle())?.contentFrame())?.url();
      await expect.poll(frameUrl, `#${id}`).toBe('chrome-error://chromewebdata/');
    }
    await expect(
      page.frameLocator('#landing').getByRole('link', { name: 'Open as Anna' }),
    ).toHaveCount(0);
    // Refused because of the response, and the response carries the review app's own directive.
    expect([...refused].sort()).toEqual(Object.values(paths).sort());
    for (const path of Object.values(paths)) {
      const answer = await request.get(`${REVIEW}${path}`);
      expect(answer.status(), path).toBe(200);
      expect(answer.headers()['content-security-policy'] ?? '', path).toContain(
        "frame-ancestors 'none'",
      );
    }
  });

  test('[spec 7.4] a foreign parent framing the site gets no overlay', async ({ page }) => {
    // The site's frame-ancestors would refuse the frame outright; the allow-list is tested by letting it through.
    await page.route('http://evil.localhost:4000/', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<iframe id="f" src="${SITE}/" width="1200" height="800"></iframe>`,
      }),
    );
    await page.route(`${SITE}/**`, async (route) => {
      const response = await route.fetch();
      const headers = { ...response.headers() };
      delete headers['content-security-policy']; // simulate a site without the CSP: the allow-list must still hold
      await route.fulfill({ response, headers });
    });
    await page.goto('http://evil.localhost:4000/');
    const frame = page.frameLocator('#f');
    await expect(frame.locator('[data-slice-type=hero]')).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(frame.locator('live-review-overlay')).toHaveCount(0);
    await expect(frame.locator('script[src*="/overlay/v1.js"]')).toHaveCount(0);
  });

  test('[spec 8.1] forged messages from a foreign frame are ignored; the real parent still works', async ({
    page,
  }) => {
    await openRoom(page);
    const forged = {
      type: 'lr:set-pins',
      pins: [
        {
          threadId: 'evil',
          anchor: { kind: 'page', xRatio: 0.5, yRatio: 0.2 },
          label: 'evil',
          badge: 'X',
          color: '#000000',
          resolved: false,
          selected: false,
        },
      ],
    };
    // A second, foreign-origin frame posts to the site frame with the site origin as target.
    await page.route('http://evil.localhost:4000/post', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<script>
          const target = window.parent.document.querySelector('[data-testid=preview-frame]').contentWindow;
          target.postMessage(${JSON.stringify({ type: 'lr:ack', protocol: 1, mode: 'browse', uiScale: 1 })}, '${SITE}');
          target.postMessage(${JSON.stringify(forged)}, '${SITE}');
        </script>`,
      }),
    );
    await page.evaluate(() => {
      const f = document.createElement('iframe');
      f.src = 'http://evil.localhost:4000/post';
      document.body.append(f);
    });
    await page.waitForTimeout(1000);
    await expect(preview(page).locator('live-review-overlay [data-lr=pin]')).toHaveCount(0);
    // the real parent's messages still work: hovering shows a chip
    const hero = preview(page).locator('[data-slice-type=hero]');
    const box = (await hero.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(preview(page).locator('live-review-overlay [data-lr=chip]')).toHaveText(
      'Hero · 2',
    );
  });

  test('[spec 8.1] an invalid payload from the real parent draws nothing and the HUD counts it', async ({
    page,
  }) => {
    await openRoom(page);
    await page.evaluate((site) => {
      const frame = document.querySelector('[data-testid=preview-frame]') as HTMLIFrameElement;
      frame.contentWindow!.postMessage(
        {
          type: 'lr:set-pins',
          pins: [
            {
              threadId: 'bad',
              anchor: { kind: 'page', xRatio: 5, yRatio: 0 },
              label: 'bad',
              color: '#ff0000',
              resolved: false,
              selected: false,
            },
          ],
        },
        site,
      );
    }, SITE);
    await page.waitForTimeout(800);
    await expect(preview(page).locator('live-review-overlay [data-lr=pin]')).toHaveCount(0);
    await expect(page.getByTestId('hud')).toContainText(/overlay invalid: 1/);
  });
});
