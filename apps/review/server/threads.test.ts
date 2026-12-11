import { createThreadsHandler, type ThreadsClientLike } from './threads';

const ROOM = 'lr-demo:abcdefghijklmnop';
const get = (query: string) => new Request(`http://127.0.0.1:5173/api/threads${query}`);
const freshRoom = async () => ({ createdAt: new Date() });

describe('[spec 11.6] thread snapshot endpoint', () => {
  it('returns the room threads from the REST client', async () => {
    const calls: string[] = [];
    const client: ThreadsClientLike = {
      async getThreads({ roomId }) {
        calls.push(roomId);
        return { data: [{ id: 'th_1' }] };
      },
      getRoom: freshRoom,
    };
    const res = await createThreadsHandler({ client })(get(`?room=${encodeURIComponent(ROOM)}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [{ id: 'th_1' }] });
    expect(calls).toEqual([ROOM]);
  });
  it('refuses an expired room with 410, like the auth endpoint (SPEC §11.1)', async () => {
    const client: ThreadsClientLike = {
      async getThreads() {
        return { data: [{ id: 'th_old' }] };
      },
      async getRoom() {
        return { createdAt: new Date(Date.now() - 25 * 3600 * 1000) };
      },
    };
    expect(
      (await createThreadsHandler({ client })(get(`?room=${encodeURIComponent(ROOM)}`))).status,
    ).toBe(410);
  });
  it('rejects a bad room id, a missing key and a non-GET; answers 502 instead of rejecting upstream', async () => {
    const client: ThreadsClientLike = {
      async getThreads() {
        throw new Error('503 from Liveblocks');
      },
      getRoom: freshRoom,
    };
    expect((await createThreadsHandler({ client })(get('?room=evil'))).status).toBe(400);
    expect((await createThreadsHandler({ client: null })(get(`?room=${ROOM}`))).status).toBe(503);
    expect(
      (
        await createThreadsHandler({ client })(
          new Request('http://x/api/threads', { method: 'POST' }),
        )
      ).status,
    ).toBe(405);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      (await createThreadsHandler({ client })(get(`?room=${encodeURIComponent(ROOM)}`))).status,
    ).toBe(502);
    errors.mockRestore();
  });
});
