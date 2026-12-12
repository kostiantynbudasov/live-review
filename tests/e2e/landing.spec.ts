import { expect, test } from './fixtures';
import { REVIEW } from './helpers';

const PLAIN =
  "Review a live website together: see each other's cursors and leave comments that stay attached to the section they are about, even when the page changes.";
const TECHNICAL =
  'Slice-anchored comments and live presence on a real headless-CMS site, inside a cross-origin review app.';

test.describe('landing', () => {
  test('[spec 12.1] the landing says what the product does in plain words first, with the technical line below it in smaller text', async ({
    page,
  }) => {
    await page.goto(`${REVIEW}/`);
    const title = page.getByRole('heading', { name: 'Live Review', level: 1 });
    const plain = title.locator('xpath=following-sibling::*[1]');
    await expect(plain).toHaveText(PLAIN);

    const technical = page.getByText(TECHNICAL, { exact: true });
    await expect(technical).toBeVisible();
    const plainBox = (await plain.boundingBox())!;
    const technicalBox = (await technical.boundingBox())!;
    expect(technicalBox.y).toBeGreaterThanOrEqual(plainBox.y + plainBox.height);

    const fontSize = (el: Element) => parseFloat(getComputedStyle(el).fontSize);
    expect(await technical.evaluate(fontSize)).toBeLessThan(await plain.evaluate(fontSize));
  });
});
