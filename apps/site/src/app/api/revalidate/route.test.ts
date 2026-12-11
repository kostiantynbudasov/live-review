import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }));

const { revalidateTag } = await import('next/cache');
const { POST } = await import('./route');

const SECRET = 'prismic-webhook-secret-for-tests';

/** The shape of Prismic's publish webhook (`api-update`); `secret` is `null` when none is set. */
function publishPayload(secret: unknown): Record<string, unknown> {
  return {
    type: 'api-update',
    masterRef: 'aBcDeF',
    releases: {},
    masks: {},
    tags: {},
    experiments: {},
    documents: ['aBcDeFgHiJ'],
    domain: 'cabf5147',
    apiUrl: 'https://cabf5147.prismic.io/api',
    secret,
  };
}

const post = (body?: string) =>
  new Request('http://localhost:3000/api/revalidate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body }),
  });
const postJson = (value: unknown) => post(JSON.stringify(value));

beforeEach(() => {
  vi.mocked(revalidateTag).mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('[spec 7.8] /api/revalidate checks the Prismic webhook secret', () => {
  it('answers 401 and keeps the cache for no body, a body without secret, or a wrong secret', async () => {
    vi.stubEnv('PRISMIC_WEBHOOK_SECRET', SECRET);
    // Same length as the real secret, last character off: the constant-time compare still refuses.
    const nearMiss = `${SECRET.slice(0, -1)}${SECRET.endsWith('x') ? 'y' : 'x'}`;
    const requests = [
      post(),
      post('not json'),
      post('null'),
      postJson(['secret', SECRET]),
      postJson({ type: 'api-update' }),
      postJson(publishPayload(null)),
      postJson(publishPayload('wrong')),
      postJson(publishPayload(nearMiss)),
      postJson(publishPayload(`${SECRET} `)),
      postJson(publishPayload({ value: SECRET })),
    ];
    for (const request of requests) {
      const res = await POST(request);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'unauthorized' });
    }
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('revalidates the prismic tag once and answers 200 for the right secret', async () => {
    vi.stubEnv('PRISMIC_WEBHOOK_SECRET', SECRET);
    const res = await POST(postJson(publishPayload(SECRET)));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ revalidated: true, now: expect.any(Number) });
    expect(revalidateTag).toHaveBeenCalledTimes(1);
    expect(vi.mocked(revalidateTag).mock.calls[0]?.[0]).toBe('prismic');
  });

  it('fails closed without PRISMIC_WEBHOOK_SECRET: even an empty or "undefined" secret gets 401', async () => {
    for (const unset of [undefined, '']) {
      vi.stubEnv('PRISMIC_WEBHOOK_SECRET', unset);
      for (const secret of ['', 'undefined', null, SECRET]) {
        const res = await POST(postJson(publishPayload(secret)));
        expect(res.status).toBe(401);
      }
      expect((await POST(post())).status).toBe(401);
    }
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
