// User-tester fallback when the browser tools cannot do the job (two isolated contexts,
// the iframe's shadow DOM, pixel boxes). docs/agents/REGULATION.md, rule 2.
// Copy to .runs/<run-id>/qa.mjs, write the scenario in `run`, then: node .runs/<run-id>/qa.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const RUN_DIR = new URL('.', import.meta.url).pathname;
/** Dev servers (FEATURE_MAP.md). The review app must be opened on 127.0.0.1, not localhost. */
export const REVIEW = 'http://127.0.0.1:5173';
export const SITE = 'http://localhost:3000';
const log = { console: [], pageErrors: [], failedRequests: [], liveblocksFromSite: [], steps: [] };

/** Watches what a person would not see but a tester must, in every frame of the page. */
function watch(page, name) {
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()))
      log.console.push(`[${name}] ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => log.pageErrors.push(`[${name}] ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400) log.failedRequests.push(`[${name}] ${r.status()} ${r.url()}`);
  });
  // The overlay has no network: nothing inside the site frame may talk to Liveblocks.
  page.on('request', (r) => {
    const frame = r.frame();
    if (frame !== page.mainFrame() && /liveblocks\.io/.test(r.url()))
      log.liveblocksFromSite.push(`[${name}] ${r.url()}`);
  });
  return page;
}

/** The site frame and the overlay's shadow root inside it. Playwright pierces open shadow roots. */
function preview(page) {
  return page.frameLocator('[data-testid=preview-frame]');
}

async function step(page, description, action, readState) {
  const before = await readState();
  await action();
  await page.waitForTimeout(300);
  const after = await readState();
  const shot = `${RUN_DIR}screens/${log.steps.length + 1}.png`;
  await page.screenshot({ path: shot });
  log.steps.push({ description, before, after, screenshot: shot });
}

async function run(browser) {
  // Example: Anna hovers Mixed cards; Boris sees her cursor chip inside that slice's box.
  const anna = watch(await (await browser.newContext()).newPage(), 'anna');
  const boris = watch(await (await browser.newContext()).newPage(), 'boris');
  await anna.goto(`${REVIEW}/`);
  const room = new URL(await anna.getByRole('link', { name: 'Open as Anna' }).getAttribute('href'), REVIEW);
  await anna.goto(room.href);
  room.searchParams.set('as', 'boris');
  await boris.goto(room.href);

  const mixedCards = (page) => preview(page).locator('[data-slice-type="mixed_cards"]');
  await step(
    boris,
    'Anna hovers Mixed cards',
    async () => {
      const box = await mixedCards(anna).boundingBox();
      await anna.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    },
    async () => {
      const cursor = preview(boris).locator('live-review-overlay [data-lr=peer]');
      return {
        peerVisible: await cursor.isVisible().catch(() => false),
        peerBox: await cursor.boundingBox().catch(() => null),
        sliceBox: await mixedCards(boris).boundingBox().catch(() => null),
      };
    },
  );
}

mkdirSync(`${RUN_DIR}screens`, { recursive: true });
const browser = await chromium.launch();
try {
  await run(browser);
} finally {
  await browser.close();
  writeFileSync(`${RUN_DIR}qa-log.json`, JSON.stringify(log, null, 2));
  console.log(JSON.stringify(log, null, 2));
}
