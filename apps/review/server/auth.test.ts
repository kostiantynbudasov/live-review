import { createAuthHandler, type LiveblocksLike } from './auth';

const ROOM = 'lr-demo:abcdefghijklmnop';
const post = (body: unknown) =>
  new Request('http://127.0.0.1:5173/api/liveblocks-auth', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

function fakeClient(createdAt: Date) {
  const calls: unknown[] = [];
  const client: LiveblocksLike = {
    async getOrCreateRoom(roomId, params) {
      calls.push(['room', roomId, params]);
      return { createdAt };
    },
    async identifyUser(userId, options) {
      calls.push(['identify', userId, options]);
      return { status: 200, body: JSON.stringify({ token: `tok-${userId}` }) };
    },
  };
  return { client, calls };
}

describe('[spec 11.2] auth handler', () => {
  const NOW = Date.parse('2026-12-11T12:00:00Z');

  it('rejects a bad room id and an unknown user with 400 without touching Liveblocks', async () => {
    const { client, calls } = fakeClient(new Date(NOW));
    const handler = createAuthHandler({ client, now: () => NOW });
    expect((await handler(post({ room: 'lr-demo:SHOUT', as: 'anna' }))).status).toBe(400);
    expect((await handler(post({ room: ROOM, as: 'eve' }))).status).toBe(400);
    expect((await handler(post('not json'))).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('refuses a room older than 24 h with 410', async () => {
    const { client } = fakeClient(new Date(NOW - 24 * 3600 * 1000 - 1));
    const res = await createAuthHandler({ client, now: () => NOW })(
      post({ room: ROOM, as: 'anna' }),
    );
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ error: 'expired' });
  });

  it('creates the room with room:write for everyone and returns the ID token for a stable user id', async () => {
    const { client, calls } = fakeClient(new Date(NOW - 3600 * 1000));
    const res = await createAuthHandler({ client, now: () => NOW })(
      post({ room: ROOM, as: 'boris' }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ token: 'tok-boris' });
    expect(calls[0]).toEqual([
      'room',
      ROOM,
      { defaultAccesses: ['room:write'], metadata: { app: 'live-review' } },
    ]);
    expect(calls[1]).toEqual([
      'identify',
      'boris',
      { userInfo: { name: 'Boris', color: '#1c7ed6', avatar: 'B' } },
    ]);
  });

  it('answers 503 "no-key" when no secret is configured, so the app can fall back to local mode', async () => {
    const res = await createAuthHandler({ client: null })(post({ room: ROOM, as: 'anna' }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: 'no-key' });
  });

  it('only accepts POST', async () => {
    const { client } = fakeClient(new Date(NOW));
    const res = await createAuthHandler({ client })(
      new Request('http://127.0.0.1:5173/api/liveblocks-auth'),
    );
    expect(res.status).toBe(405);
  });

  it('answers 502 instead of rejecting when Liveblocks itself fails (a revoked key, no network)', async () => {
    const client: LiveblocksLike = {
      getOrCreateRoom: async () => {
        throw new Error('401 Unauthorized');
      },
      identifyUser: async () => ({ status: 200, body: '{}' }),
    };
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await createAuthHandler({ client })(post({ room: ROOM, as: 'anna' }));
    errors.mockRestore();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'upstream' });
  });
});
