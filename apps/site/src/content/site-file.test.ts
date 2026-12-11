import { expect, it } from 'vitest';
import { isSiteFile } from './site-file';

it('[spec 7.7] a root-relative path is a file of the site; a Prismic URL and a protocol-relative URL are not', () => {
  expect(isSiteFile('/live-review-two-windows.jpg')).toBe(true);
  expect(isSiteFile('https://images.prismic.io/repo/picture.png?auto=format,compress')).toBe(false);
  expect(isSiteFile('//images.prismic.io/repo/picture.png')).toBe(false);
  expect(isSiteFile('')).toBe(false);
});
