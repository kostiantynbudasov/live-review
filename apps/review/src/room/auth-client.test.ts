import { authEndpointFor, authOutcome, failureForRoomError, TOKEN_REUSE_MS } from './auth-client';

describe('[spec 12.1] auth answers → room states', () => {
  it('maps 200 with a token to live, 503 to local mode, 410 to expired, anything else to unknown', () => {
    expect(authOutcome(200, { token: 't' })).toEqual({ kind: 'live', token: 't' });
    expect(authOutcome(200, {})).toEqual({ kind: 'failed', failure: 'unknown' });
    expect(authOutcome(503, { error: 'no-key' })).toEqual({ kind: 'local' });
    expect(authOutcome(410, { error: 'expired' })).toEqual({ kind: 'failed', failure: 'expired' });
    expect(authOutcome(500, null)).toEqual({ kind: 'failed', failure: 'unknown' });
  });
  it('[spec 11.2] reuses the probe token for every ask in the first seconds, then fetches', async () => {
    let clock = 1_000_000;
    const endpoint = authEndpointFor('anna', 'first', () => clock);
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
      calls.push(String(init.body));
      return new Response(JSON.stringify({ token: `fetched-${calls.length}` }), { status: 200 });
    }) as unknown as typeof fetch;
    try {
      // The SDK's start: one ask per scope, concurrently, before its own cache holds the token.
      const start = await Promise.all([endpoint('lr-demo:x'), endpoint('lr-demo:x')]);
      expect(start).toEqual([{ token: 'first' }, { token: 'first' }]);
      expect(calls).toEqual([]);
      clock += TOKEN_REUSE_MS; // the SDK's cache expired: a fresh token, never the probe's
      expect(await endpoint('lr-demo:x')).toEqual({ token: 'fetched-1' });
    } finally {
      globalThis.fetch = original;
    }
    expect(calls).toEqual(['{"room":"lr-demo:x","as":"anna"}']);
  });
  it('[spec 11.2] a refused fetch after the window reaches the SDK as an error', async () => {
    let clock = 0;
    const endpoint = authEndpointFor('anna', 'first', () => clock);
    clock = TOKEN_REUSE_MS;
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: 'expired' }), {
        status: 410,
      })) as unknown as typeof fetch;
    try {
      expect(await endpoint('lr-demo:x')).toEqual({ error: 'forbidden', reason: 'expired' });
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('[spec 11.5] the SDK stops a running room with ROOM_CONNECTION_ERROR -1', () => {
  // What `@liveblocks/core` fires when the authEndpoint answers `forbidden` after start.
  const stopped = { context: { type: 'ROOM_CONNECTION_ERROR', code: -1 } };
  const server = (status: number, body: unknown) => {
    const asked: string[] = [];
    const fetchImpl = (async (_url: unknown, init: RequestInit) => {
      asked.push(String(init.body));
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { asked, fetchImpl };
  };

  it('[spec 11.5] a -1 whose probe answers 410 is the expired state', async () => {
    const { asked, fetchImpl } = server(410, { error: 'expired' });
    const failure = await failureForRoomError(stopped, 'lr-demo:x', 'anna', fetchImpl);
    expect(failure).toBe('expired');
    expect(asked).toEqual(['{"room":"lr-demo:x","as":"anna"}']);
  });

  it('[spec 11.5] a -1 whose probe answers 200 is no failure: the room keeps its connection bar', async () => {
    const { asked, fetchImpl } = server(200, { token: 't' });
    expect(await failureForRoomError(stopped, 'lr-demo:x', 'anna', fetchImpl)).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it('[spec 12.1] a full room needs no probe; other errors change nothing', async () => {
    const { asked, fetchImpl } = server(410, { error: 'expired' });
    const full = { context: { type: 'ROOM_CONNECTION_ERROR', code: 4005 } };
    expect(await failureForRoomError(full, 'lr-demo:x', 'anna', fetchImpl)).toBe('full');
    const other = { context: { type: 'CREATE_THREAD_ERROR' } };
    expect(await failureForRoomError(other, 'lr-demo:x', 'anna', fetchImpl)).toBeNull();
    expect(asked).toEqual([]);
  });
});
