import { expect, test } from '@playwright/test';

const SITE = process.env.SMOKE_SITE_URL ?? 'https://live-review-site.vercel.app';

/** The source list of one CSP directive, e.g. `frame-src` → ['https://site.example']. */
function sources(csp: string | undefined, directive: string): string[] {
  const entry = (csp ?? '')
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .find(([name]) => name === directive);
  return entry ? entry.slice(1) : [];
}

// SPEC §14.3. Reads only: one room is created (the daily cron deletes it), no comment is posted,
// and the one auth call stays far below the firewall's 10 per minute.
test('[spec 14.3] production: a fresh room connects to the site and to Liveblocks', async ({
  page,
  baseURL,
}) => {
  const auth: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/liveblocks-auth')
      auth.push(r.url());
  });
  await page.goto('/');
  const href = await page.getByRole('link', { name: 'Open as Anna' }).getAttribute('href');
  const url = new URL(href!, baseURL);
  url.searchParams.set('lr-debug', '1');
  await page.goto(url.toString());

  const hud = page.getByTestId('hud');
  await expect(hud).toContainText('bridge: connected');
  // Local mode here means the key is missing or refused (SPEC §11.7): the demo is degraded.
  await expect(hud).toContainText('collab: live · connected');
  await expect(page.getByText(/^Local mode/)).toHaveCount(0);
  // One auth call per room open (SPEC §11.2): an SDK upgrade that asks more often shows here.
  expect(auth).toHaveLength(1);
  // The published homepage from Prismic: eight slices, all located (SPEC §6.4).
  await expect(page.getByTestId('hud-slice')).toHaveCount(8);
  await expect(hud).toContainText('settled: true');
  // The frame shows the site this smoke checks, so both tests talk about the same deployment.
  const frameSrc = await page.getByTestId('preview-frame').getAttribute('src');
  expect(new URL(frameSrc!).origin).toBe(new URL(SITE).origin);
});

test('[spec 14.3] production: the site and the review app name each other in their CSPs', async ({
  request,
  baseURL,
}) => {
  // `frame-src` is written by hand in apps/review/vercel.json, SITE_ORIGIN lives in Vercel's env:
  // only the deployed headers show whether the two still agree.
  const review = await request.get('/');
  const frameSrc = sources(review.headers()['content-security-policy'], 'frame-src');
  expect(frameSrc).toContain(new URL(SITE).origin);
  expect(frameSrc.filter((src) => src.includes('*'))).toEqual([]); // `https://*.vercel.app` too
  const home = await request.get(`${SITE}/`);
  expect(home.status()).toBe(200);
  const ancestors = sources(home.headers()['content-security-policy'], 'frame-ancestors');
  expect(ancestors).toContain(new URL(baseURL!).origin);
  expect(ancestors.filter((src) => src.includes('*'))).toEqual([]);
  const blocked = await request.get(`${SITE}/blocked`);
  expect(sources(blocked.headers()['content-security-policy'], 'frame-ancestors')).toEqual([
    "'none'",
  ]);
});

// SPEC §14.2. The review app is never framed: its frame holds the site, not the other way round.
// A page that could frame it could lay its own buttons over the room's (clickjacking).
test('[spec 14.2] production: the review app refuses to be framed, on the landing and in a room', async ({
  request,
}) => {
  // A room URL is a static rewrite to index.html: reading it creates no room.
  for (const path of ['/', '/r/lr-demo:abcdefghijklmnop']) {
    const review = await request.get(path);
    expect(review.status(), path).toBe(200);
    expect(sources(review.headers()['content-security-policy'], 'frame-ancestors'), path).toEqual([
      "'none'",
    ]);
  }
});
