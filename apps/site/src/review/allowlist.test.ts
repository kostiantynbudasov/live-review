import { describe, expect, it } from 'vitest';
import { allowlistFromEnv, isAllowedReviewOrigin, originOf } from './allowlist';

describe('[spec 7.4] review origin allow-list', () => {
  it('defaults to the dev review origin on 127.0.0.1, never localhost', () => {
    const list = allowlistFromEnv({});
    expect(isAllowedReviewOrigin('http://127.0.0.1:5173', list)).toBe(true);
    expect(isAllowedReviewOrigin('http://localhost:5173', list)).toBe(false);
    expect(isAllowedReviewOrigin('http://evil.localhost:4000', list)).toBe(false);
    expect(isAllowedReviewOrigin(null, list)).toBe(false);
  });
  it('trusts nobody in production when the variable is missing', () => {
    const list = allowlistFromEnv({ NODE_ENV: 'production' });
    expect(isAllowedReviewOrigin('http://127.0.0.1:5173', list)).toBe(false);
    expect(list.origins).toEqual([]);
  });
  it('reads exact origins from the environment and matches nothing else (SPEC §7.4)', () => {
    const list = allowlistFromEnv({
      NEXT_PUBLIC_REVIEW_ORIGINS: 'https://live-review.vercel.app, https://review.example.com',
      // The removed preview regex: a deploy that still sets it must not widen the list.
      NEXT_PUBLIC_REVIEW_ORIGIN_PATTERN: '^https://live-review-[a-z0-9-]+-team\\.vercel\\.app$',
    });
    expect(list.origins).toEqual(['https://live-review.vercel.app', 'https://review.example.com']);
    expect(isAllowedReviewOrigin('https://live-review.vercel.app', list)).toBe(true);
    expect(isAllowedReviewOrigin('https://live-review-abc123-team.vercel.app', list)).toBe(false);
    expect(isAllowedReviewOrigin('https://live-review.vercel.app.evil.com', list)).toBe(false);
    expect(isAllowedReviewOrigin('http://127.0.0.1:5173', list)).toBe(false);
  });
  it('extracts an origin from a referrer', () => {
    expect(originOf('http://127.0.0.1:5173/r/x?as=anna')).toBe('http://127.0.0.1:5173');
    expect(originOf('')).toBeNull();
  });
});
