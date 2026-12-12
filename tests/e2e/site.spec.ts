import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { openRoom, preview, SITE } from './helpers';

const HERO_IMAGE = /^Live Review in two review windows/;
const STARTER_IMAGE = /images\.prismic\.io\/next-instant-start\/.*hero_interface/;

function starterImageRequests(page: Page) {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (STARTER_IMAGE.test(request.url())) urls.push(request.url());
  });
  return urls;
}

const loaded = (img: HTMLImageElement) => ({
  origin: new URL(img.currentSrc).origin,
  decoded: img.complete && img.naturalWidth > 0,
});

test.describe('site (M1)', () => {
  test('[spec 6.4] the homepage renders the 8 slices in the published order with data-slice-id on every root but split_feature', async ({
    page,
  }) => {
    await page.goto(`${SITE}/`);
    const types = await page
      .locator('[data-slice-type]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-slice-type')));
    expect(types).toEqual([
      'nav_bar',
      'hero',
      'mixed_cards',
      'card_grid',
      'reveal_banner',
      'split_feature',
      'call_to_action',
      'resource_links',
    ]);
    const withId = await page
      .locator('[data-slice-id]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-slice-type')));
    expect(withId).toEqual([
      'nav_bar',
      'hero',
      'mixed_cards',
      'card_grid',
      'reveal_banner',
      'call_to_action',
      'resource_links',
    ]);
    await expect(page.locator('[data-slice-type=nav_bar]')).toHaveAttribute(
      'data-slice-variation',
      'sticky',
    );
  });

  test('[spec 7.3] after hydration the DOM holds a marker pair for each slice, including split_feature', async ({
    page,
  }) => {
    await page.goto(`${SITE}/`);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT);
          const ids = new Set<string>();
          while (walker.nextNode()) {
            const m = /^prismic-slice-start:(.+)$/.exec((walker.currentNode as Comment).data);
            if (m) ids.add(m[1]!.split('$')[0]!);
          }
          return [...ids].sort();
        }),
      )
      .toEqual([
        'call_to_action',
        'card_grid',
        'hero',
        'mixed_cards',
        'nav_bar',
        'resource_links',
        'reveal_banner',
        'split_feature',
      ]);
  });

  test('[spec 6.4] /about renders two card_grid slices with distinct instance ids', async ({
    page,
  }) => {
    await page.goto(`${SITE}/about`);
    const ids = await page
      .locator('[data-slice-type=card_grid]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-slice-id')));
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  test('[spec 7.6] ?order= renders the slices in that order on the server (ADR-003)', async ({
    page,
  }) => {
    await page.goto(`${SITE}/`);
    const ids = await page
      .locator('[data-slice-id]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-slice-id')!));
    const mixed = ids.find((id) => id.startsWith('mixed_cards'))!;
    const hero = ids.find((id) => id.startsWith('hero'))!;
    const order = [mixed, hero].join(',');
    await page.goto(`${SITE}/?order=${encodeURIComponent(order)}`);
    const types = await page
      .locator('[data-slice-type]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-slice-type')));
    expect(types).toEqual(['mixed_cards', 'hero']);
  });

  test("[spec 7.7] the homepage hero shows the site's own picture of Live Review, loaded from the site and not from the starter's repository", async ({
    page,
  }) => {
    const starter = starterImageRequests(page);
    await page.goto(`${SITE}/`);
    const image = page.locator('[data-slice-type=hero]').getByRole('img', { name: HERO_IMAGE });
    await expect.poll(() => image.evaluate(loaded)).toEqual({ origin: SITE, decoded: true });
    expect(starter).toEqual([]);
  });

  test('[spec 7.7] the same picture loads in the hero when the homepage is framed in a room', async ({
    page,
  }) => {
    const starter = starterImageRequests(page);
    await openRoom(page, 'anna');
    const image = preview(page)
      .locator('[data-slice-type=hero]')
      .getByRole('img', { name: HERO_IMAGE });
    await expect.poll(() => image.evaluate(loaded)).toEqual({ origin: SITE, decoded: true });
    expect(starter).toEqual([]);
  });
});
