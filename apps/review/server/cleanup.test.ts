import { createCleanupHandler, type CleanupClientLike } from './cleanup';
import { ROOM_TTL_MS } from './auth';

const SECRET = 'cron-secret-for-tests';
const NOW = Date.parse('2026-12-11T04:00:00Z');
const HOUR = 3600 * 1000;
const QUERY = 'roomId^"lr-demo:"';

type Room = { id: string; createdAt: Date | string };
type Page = { nextCursor: string | null; data: Room[] };

/** A fake Liveblocks client that serves fixed pages and records every call it receives. */
function fakeClient(pages: Page[], rejectDeleteOf: string[] = []) {
  const getRoomsCalls: { query: string; limit?: number; startingAfter?: string }[] = [];
  const deleted: string[] = [];
  let page = 0;
  const client: CleanupClientLike = {
    async getRooms(params) {
      getRoomsCalls.push(params);
      const next = pages[page++];
      if (!next) throw new Error(`fake: no page ${page - 1}`);
      return next;
    },
    async deleteRoom(roomId) {
      if (rejectDeleteOf.includes(roomId)) throw new Error(`fake: cannot delete ${roomId}`);
      deleted.push(roomId);
    },
  };
  return { client, getRoomsCalls, deleted };
}

const room = (id: string, ageMs: number): Room => ({ id, createdAt: new Date(NOW - ageMs) });
const get = (headers: Record<string, string> = {}, method = 'GET') =>
  new Request('http://127.0.0.1:5173/api/cleanup', { method, headers });
const authed = () => get({ authorization: `Bearer ${SECRET}` });

describe('[spec 11.1] cleanup cron: the second place the 24 h TTL is enforced', () => {
  it('deletes lr-demo rooms older than 24 h, keeps younger ones and exactly-24 h ones, and reports the counts', async () => {
    const { client, deleted } = fakeClient([
      {
        nextCursor: null,
        data: [
          room('lr-demo:aaaaaaaaaaaaaaaa', 25 * HOUR),
          room('lr-demo:bbbbbbbbbbbbbbbb', 1 * HOUR),
          room('lr-demo:cccccccccccccccc', ROOM_TTL_MS), // the boundary: not strictly older
          room('lr-demo:dddddddddddddddd', ROOM_TTL_MS + 1),
        ],
      },
    ]);
    const res = await createCleanupHandler({ client, cronSecret: SECRET, now: () => NOW })(
      authed(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ scanned: 4, deleted: 2, kept: 2, failed: 0 });
    expect(deleted).toEqual(['lr-demo:aaaaaaaaaaaaaaaa', 'lr-demo:dddddddddddddddd']);
  });

  it('accepts createdAt as an ISO string, as the REST API serialises it', async () => {
    const { client, deleted } = fakeClient([
      {
        nextCursor: null,
        data: [
          { id: 'lr-demo:eeeeeeeeeeeeeeee', createdAt: new Date(NOW - 30 * HOUR).toISOString() },
        ],
      },
    ]);
    const res = await createCleanupHandler({ client, cronSecret: SECRET, now: () => NOW })(
      authed(),
    );
    expect(await res.json()).toMatchObject({ deleted: 1 });
    expect(deleted).toEqual(['lr-demo:eeeeeeeeeeeeeeee']);
  });

  it('never deletes a room whose id is not an lr-demo room, and asks Liveblocks only for the lr-demo prefix', async () => {
    const { client, deleted, getRoomsCalls } = fakeClient([
      {
        nextCursor: null,
        data: [
          room('production-room', 100 * HOUR),
          room('lr-demo-but-no-colon', 100 * HOUR),
          room('LR-DEMO:aaaaaaaaaaaaaaaa', 100 * HOUR),
          room('lr-demo:ffffffffffffffff', 100 * HOUR),
        ],
      },
    ]);
    const res = await createCleanupHandler({ client, cronSecret: SECRET, now: () => NOW })(
      authed(),
    );
    expect(await res.json()).toEqual({ scanned: 4, deleted: 1, kept: 3, failed: 0 });
    expect(deleted).toEqual(['lr-demo:ffffffffffffffff']);
    expect(getRoomsCalls).toStrictEqual([{ query: QUERY, limit: 100 }]);
  });

  it('answers 401 without any Liveblocks call for a missing header, a wrong secret, or no CRON_SECRET at all', async () => {
    const { client, deleted, getRoomsCalls } = fakeClient([
      { nextCursor: null, data: [room('lr-demo:aaaaaaaaaaaaaaaa', 48 * HOUR)] },
    ]);
    const handler = createCleanupHandler({ client, cronSecret: SECRET, now: () => NOW });
    expect((await handler(get())).status).toBe(401);
    expect((await handler(get({ authorization: 'Bearer wrong' }))).status).toBe(401);
    // Same length as the real header, last character off: the constant-time compare still refuses.
    const nearMiss = `Bearer ${SECRET.slice(0, -1)}${SECRET.endsWith('x') ? 'y' : 'x'}`;
    expect((await handler(get({ authorization: nearMiss }))).status).toBe(401);
    expect((await handler(get({ authorization: SECRET }))).status).toBe(401);
    const unset = createCleanupHandler({ client, cronSecret: undefined, now: () => NOW });
    expect((await unset(authed())).status).toBe(401);
    expect((await unset(get({ authorization: 'Bearer undefined' }))).status).toBe(401);
    expect((await unset(get({ authorization: 'Bearer ' }))).status).toBe(401);
    expect(getRoomsCalls).toEqual([]);
    expect(deleted).toEqual([]);
  });

  it('answers 405 to a non-GET and 503 "no-key" without a client; nothing is deleted', async () => {
    const { client, deleted, getRoomsCalls } = fakeClient([
      { nextCursor: null, data: [room('lr-demo:aaaaaaaaaaaaaaaa', 48 * HOUR)] },
    ]);
    const post = await createCleanupHandler({ client, cronSecret: SECRET, now: () => NOW })(
      get({ authorization: `Bearer ${SECRET}` }, 'POST'),
    );
    expect(post.status).toBe(405);
    const noKey = await createCleanupHandler({ client: null, cronSecret: SECRET, now: () => NOW })(
      authed(),
    );
    expect(noKey.status).toBe(503);
    expect(await noKey.json()).toEqual({ error: 'no-key' });
    expect(getRoomsCalls).toEqual([]);
    expect(deleted).toEqual([]);
  });

  it('pages through every page with startingAfter and deletes the old rooms from each', async () => {
    const { client, deleted, getRoomsCalls } = fakeClient([
      {
        nextCursor: 'cursor-1',
        data: [room('lr-demo:aaaaaaaaaaaaaaaa', 48 * HOUR), room('lr-demo:bbbbbbbbbbbbbbbb', HOUR)],
      },
      {
        nextCursor: 'cursor-2',
        data: [room('lr-demo:cccccccccccccccc', 48 * HOUR)],
      },
      {
        nextCursor: null,
        data: [room('lr-demo:dddddddddddddddd', 48 * HOUR), room('lr-demo:eeeeeeeeeeeeeeee', HOUR)],
      },
    ]);
    const res = await createCleanupHandler({ client, cronSecret: SECRET, now: () => NOW })(
      authed(),
    );
    expect(await res.json()).toEqual({ scanned: 5, deleted: 3, kept: 2, failed: 0 });
    expect(getRoomsCalls).toStrictEqual([
      { query: QUERY, limit: 100 },
      { query: QUERY, limit: 100, startingAfter: 'cursor-1' },
      { query: QUERY, limit: 100, startingAfter: 'cursor-2' },
    ]);
    expect(deleted).toEqual([
      'lr-demo:aaaaaaaaaaaaaaaa',
      'lr-demo:cccccccccccccccc',
      'lr-demo:dddddddddddddddd',
    ]);
  });

  it('counts a deleteRoom failure as failed, deletes the other old rooms and still answers 200', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client, deleted } = fakeClient(
      [
        {
          nextCursor: null,
          data: [
            room('lr-demo:aaaaaaaaaaaaaaaa', 48 * HOUR),
            room('lr-demo:bbbbbbbbbbbbbbbb', 48 * HOUR),
            room('lr-demo:cccccccccccccccc', 48 * HOUR),
          ],
        },
      ],
      ['lr-demo:bbbbbbbbbbbbbbbb'],
    );
    const res = await createCleanupHandler({ client, cronSecret: SECRET, now: () => NOW })(
      authed(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ scanned: 3, deleted: 2, kept: 0, failed: 1 });
    expect(deleted).toEqual(['lr-demo:aaaaaaaaaaaaaaaa', 'lr-demo:cccccccccccccccc']);
    expect(errors).toHaveBeenCalledTimes(1);
    errors.mockRestore();
  });

  it('answers 502 "upstream" instead of rejecting when getRooms fails', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client, deleted } = fakeClient([]); // the fake throws on the first page
    const res = await createCleanupHandler({ client, cronSecret: SECRET, now: () => NOW })(
      authed(),
    );
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'upstream' });
    expect(deleted).toEqual([]);
    expect(errors).toHaveBeenCalledTimes(1);
    errors.mockRestore();
  });
});
