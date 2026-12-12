import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import {
  controlReviewVisibility,
  deleteRooms,
  placePin,
  preview,
  REVIEW,
  setReviewTabHidden,
  waitForSettled,
} from './helpers';

// A thread Boris's tab knows only from the `/api/threads` snapshot (SPEC §11.6). The SDK's
// first thread-list read misses a just-created thread at random (ADR-011); here it misses it every
// time: Boris's context answers that read with the real response emptied of threads. One comment
// per run; the room is deleted afterwards.

const rooms: string[] = [];
test.afterEach(() => deleteRooms(rooms));

const SDK_THREAD_LIST = /^https:\/\/api\.liveblocks\.io\/v2\/c\/rooms\/[^/]+\/threads\?/;
const SNAPSHOT_READ = /\/api\/threads\?room=/;
const THREAD = 'Thread 1 by Anna';

const article = (page: Page) => page.getByRole('article', { name: THREAD });
const pin = (page: Page) =>
  preview(page).locator(`live-review-overlay [data-lr=pin][aria-label="${THREAD}"]`);
const resolvedHeading = (page: Page) => page.getByText(/^Resolved · 1/);

async function waitUntil(page: Page, at: number) {
  const left = at - Date.now();
  if (left > 0) await page.waitForTimeout(left);
}

/** Samples `check` every 100 ms for `ms`; returns when (ms from the start) it was false. */
async function falseDuring(page: Page, check: () => Promise<boolean>, ms = 5_000) {
  const start = Date.now();
  const misses: number[] = [];
  while (Date.now() - start < ms) {
    if (!(await check())) misses.push(Date.now() - start);
    await page.waitForTimeout(100);
  }
  return misses;
}

/** Ms from `since` until `check` holds, polled every 100 ms; null if not within `limit` ms of `since`. */
async function msUntil(page: Page, since: number, check: () => Promise<boolean>, limit = 15_000) {
  while (Date.now() - since < limit) {
    if (await check()) return Date.now() - since;
    await page.waitForTimeout(100);
  }
  return null;
}

/** What a tab shows for the thread: under Resolved with a grey pin, or open with a plain pin. */
const showsResolved = (page: Page, resolved: boolean) => async () =>
  (await resolvedHeading(page).count()) === (resolved ? 1 : 0) &&
  (await pin(page).getAttribute('data-resolved')) === String(resolved);

test.describe('snapshot-only threads @realtime', () => {
  test("[spec 11.6] a thread Boris knows only from the snapshot shows Anna's Resolve 90 s after his load and his own Resolve and Reopen; the snapshot is re-read at most every 4 s and never while the tab is hidden", async ({
    browser,
    request,
  }) => {
    test.setTimeout(240_000);

    // Anna opens a room and comments on Hero.
    const anna = await (await browser.newContext()).newPage();
    await anna.goto(`${REVIEW}/`);
    const href = await anna.getByRole('link', { name: 'Open as Anna' }).getAttribute('href');
    const url = new URL(href!, REVIEW);
    url.searchParams.set('lr-debug', '1');
    await anna.goto(url.toString());
    await expect(anna.getByTestId('hud')).toContainText('collab: live · connected');
    await waitForSettled(anna);
    const roomId = decodeURIComponent(url.pathname.split('/').pop()!);
    rooms.push(roomId);
    // The room's threads as the server holds them (REST through the review app, read-consistent).
    const serverThreads = async () =>
      (
        (await (
          await request.get(`${REVIEW}/api/threads?room=${encodeURIComponent(roomId)}`)
        ).json()) as {
          data: { resolved: boolean }[];
        }
      ).data;
    const annaReads: number[] = [];
    anna.on('request', (r) => SNAPSHOT_READ.test(r.url()) && annaReads.push(Date.now()));
    await placePin(anna, 'hero', 0.5, 0.12);
    await anna.getByRole('textbox', { name: 'Comment' }).fill('Tighten the headline');
    await anna.getByRole('button', { name: 'Send' }).click();
    const annaSent = Date.now();
    await expect(article(anna)).toBeVisible();
    // The snapshot (server REST, read-consistent) lists it before Boris loads.
    await expect.poll(serverThreads, { timeout: 15_000 }).toHaveLength(1);

    // Boris loads; the SDK's first thread list comes back without the thread.
    const borisContext = await browser.newContext();
    await controlReviewVisibility(borisContext);
    let emptied = 0;
    await borisContext.route(
      SDK_THREAD_LIST,
      async (route) => {
        const response = await route.fetch();
        const body = (await response.json()) as Record<string, unknown>;
        emptied++;
        await route.fulfill({ response, json: { ...body, data: [] } });
      },
      { times: 1 },
    );
    // One re-read after the tab is visible again fails as the server's upstream error does (502).
    let failNext = false;
    let failedAt: number | null = null;
    await borisContext.route(SNAPSHOT_READ, async (route) => {
      if (!failNext) return route.continue();
      failNext = false;
      failedAt = Date.now();
      await route.fulfill({ status: 502, json: { error: 'upstream' } });
    });
    const boris = await borisContext.newPage();
    const borisReads: number[] = [];
    boris.on('request', (r) => SNAPSHOT_READ.test(r.url()) && borisReads.push(Date.now()));
    url.searchParams.set('as', 'boris');
    const load = Date.now();
    await boris.goto(url.toString());
    await expect(boris.getByTestId('hud')).toContainText('collab: live · connected');
    await waitForSettled(boris);
    await expect(article(boris)).toContainText('Tighten the headline');
    await expect(pin(boris)).toBeVisible({ timeout: 15_000 });
    expect(emptied, "the SDK's first thread-list read was answered without the thread").toBe(1);

    // Criterion 3: hidden from 10 s to 40 s after the load.
    await waitUntil(boris, load + 10_000);
    await setReviewTabHidden(boris, true);
    const hiddenAt = Date.now();
    await waitUntil(boris, load + 40_000);
    await setReviewTabHidden(boris, false);
    const shownAt = Date.now();
    await waitUntil(boris, load + 50_000);
    failNext = true;

    await waitUntil(boris, load + 92_000);
    // A failed re-read keeps the thread and its pin, and the re-reads go on.
    expect.soft(failedAt, 'one re-read was answered 502').not.toBeNull();
    await expect.soft(article(boris), 'the thread after a failed re-read').toBeVisible();
    await expect.soft(pin(boris), 'the pin after a failed re-read').toBeVisible();
    expect
      .soft(
        borisReads.filter((t) => failedAt !== null && t > failedAt + 1_000).length,
        're-reads after the failed one',
      )
      .toBeGreaterThanOrEqual(5);
    // Criterion 3, counted.
    const rel = (t: number) => ((t - load) / 1000).toFixed(1);
    const initial = borisReads.filter((t) => t - borisReads[0]! < 1_000);
    const later = borisReads.slice(initial.length);
    const gaps = later.map((t, i) => t - (i === 0 ? initial.at(-1)! : later[i - 1]!));
    console.info(
      `Boris /api/threads reads at s after load: ${borisReads.map(rel).join(', ')}\n` +
        `hidden ${rel(hiddenAt)}–${rel(shownAt)} s; initial reads ${initial.length}; ` +
        `smallest gap after them ${Math.min(...gaps)} ms; Anna reads after her Send: ` +
        `${annaReads.filter((t) => t > annaSent).length}`,
    );
    expect
      .soft(
        borisReads.filter((t) => t > hiddenAt && t < shownAt).map(rel),
        'reads while the tab was hidden',
      )
      .toEqual([]);
    expect.soft(Math.min(...gaps), 'smallest gap between re-reads, ms').toBeGreaterThan(3_800);
    expect
      .soft(
        borisReads.filter((t) => t > shownAt + 4_500 && t < shownAt + 50_000).length,
        're-reads resume once visible: one per 4 s over 45.5 s',
      )
      .toBeGreaterThanOrEqual(10);
    expect(
      annaReads.filter((t) => t > annaSent),
      'a tab with no snapshot-only thread does not re-read',
    ).toEqual([]);

    // Criterion 1: Anna resolves more than 90 s after Boris's load.
    await article(anna).getByRole('button', { name: 'Resolve' }).click();
    await expect.soft(resolvedHeading(boris), "Anna's Resolve in Boris's sidebar").toBeVisible({
      timeout: 10_000,
    });
    await expect
      .soft(pin(boris), "Anna's Resolve on Boris's pin")
      .toHaveAttribute('data-resolved', 'true', { timeout: 10_000 });
    // Anna reopens, so that Boris starts from an open thread.
    await resolvedHeading(anna).click();
    await article(anna).getByRole('button', { name: 'Reopen' }).click();
    await expect(article(boris).getByRole('button', { name: 'Resolve' })).toBeVisible({
      timeout: 10_000,
    });

    // Criterion 2: Boris resolves, then reopens, in his own tab. After each, his tab must not flip
    // back in the next 5 s (a 4 s re-read falls in that window), and Anna's catch-up is measured.
    const followed: string[] = [];
    let wrote = Date.now();
    await article(boris).getByRole('button', { name: 'Resolve' }).click();
    await expect.soft(resolvedHeading(boris), "Boris's Resolve in his sidebar").toBeVisible({
      timeout: 5_000,
    });
    await expect
      .soft(pin(boris), "Boris's Resolve on his pin")
      .toHaveAttribute('data-resolved', 'true', { timeout: 5_000 });
    const [resolveFlips, annaResolve] = await Promise.all([
      falseDuring(boris, showsResolved(boris, true)),
      msUntil(anna, wrote, showsResolved(anna, true)),
    ]);
    expect.soft(resolveFlips, "Boris's tab left Resolved in the 5 s after his Resolve").toEqual([]);
    followed.push(`Resolve: ${annaResolve === null ? 'not within 15 s' : `${annaResolve} ms`}`);
    await expect
      .poll(async () => (await serverThreads())[0]?.resolved, { message: 'the server applied it' })
      .toBe(true);
    await resolvedHeading(boris).click({ timeout: 5_000 });
    wrote = Date.now();
    await article(boris).getByRole('button', { name: 'Reopen' }).click();
    await expect
      .soft(article(boris).getByRole('button', { name: 'Resolve' }), "Boris's Reopen")
      .toBeVisible({ timeout: 5_000 });
    await expect.soft(pin(boris)).toHaveAttribute('data-resolved', 'false', { timeout: 5_000 });
    const [reopenFlips, annaReopen] = await Promise.all([
      falseDuring(boris, showsResolved(boris, false)),
      msUntil(anna, wrote, showsResolved(anna, false)),
    ]);
    expect.soft(reopenFlips, "Boris's tab left Open in the 5 s after his Reopen").toEqual([]);
    followed.push(`Reopen: ${annaReopen === null ? 'not within 15 s' : `${annaReopen} ms`}`);
    await expect.poll(async () => (await serverThreads())[0]?.resolved).toBe(false);
    // A measurement, not a criterion: how long Anna's tab (her SDK holds the thread) takes to show
    // Boris's writes.
    console.info(`Anna's tab follows Boris's ${followed.join('; ')}`);
    test
      .info()
      .annotations.push({ type: "Anna's tab follows Boris's", description: followed.join('; ') });
  });
});
