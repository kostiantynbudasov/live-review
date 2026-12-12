import { expect, test } from './fixtures';
import { openRoom, preview, REVIEW, SITE } from './helpers';

test.describe('review mode (SPEC §7.4, §7.5)', () => {
  test('[spec 7.5] at top level the site shows the cookie banner and sends the analytics beacon', async ({
    page,
  }) => {
    const beacon = page.waitForRequest(
      (r) => r.url().endsWith('/api/analytics') && r.method() === 'POST',
    );
    await page.goto(`${SITE}/`);
    await expect(page.getByRole('dialog', { name: 'Cookies' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Accept' })).toBeVisible();
    await beacon;
    await expect(page.locator('live-review-overlay')).toHaveCount(0);
  });

  test('[spec 7.5] embedded by the review app: no banner, no beacon, and the overlay is loaded from the parent origin', async ({
    page,
  }) => {
    const beacons: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/analytics')) beacons.push(r.url());
    });
    const overlayRequest = page.waitForRequest((r) => r.url() === `${REVIEW}/overlay/v1.js`);
    await openRoom(page);
    await overlayRequest;
    await expect(preview(page).locator('live-review-overlay')).toHaveCount(1);
    await expect(preview(page).getByRole('dialog', { name: 'Cookies' })).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(beacons).toEqual([]);
    await expect(preview(page).locator('html')).toHaveAttribute('data-review', 'connected');
  });

  test('[spec 7.4] frame-ancestors headers: the review origin on /, none on /blocked', async ({
    request,
  }) => {
    const home = await request.get(`${SITE}/`);
    expect(home.headers()['content-security-policy']).toBe(`frame-ancestors 'self' ${REVIEW}`);
    const blocked = await request.get(`${SITE}/blocked`);
    expect(blocked.headers()['content-security-policy']).toBe("frame-ancestors 'none'");
  });
});
