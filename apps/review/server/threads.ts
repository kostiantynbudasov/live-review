/**
 * `GET /api/threads?room=<id>` (SPEC §11.6): a read-consistent snapshot of a room's threads
 * through the REST API. The SDK's first thread-list read in the browser can miss a thread created
 * seconds before the load, and its later reads do not bring an unchanged one in (ADR-011); the
 * review app merges this snapshot for the threads the SDK lacks.
 */
import { ROOM_ID, ROOM_TTL_MS } from './auth.js';

/** The slice of `@liveblocks/node`'s client the snapshot needs; tests pass a fake. */
export interface ThreadsClientLike {
  getThreads(params: { roomId: string }): Promise<{ data: unknown[] }>;
  getRoom(roomId: string): Promise<{ createdAt: Date | string }>;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

export function createThreadsHandler(deps: {
  /** `null` when `LIVEBLOCKS_SECRET_KEY` is missing or unusable. */
  client: ThreadsClientLike | null;
}): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'GET') return json(405, { error: 'method' });
    const { client } = deps;
    if (!client) return json(503, { error: 'no-key' });
    const room = new URL(request.url).searchParams.get('room') ?? '';
    if (!ROOM_ID.test(room)) return json(400, { error: 'room' });
    try {
      const info = await client.getRoom(room);
      if (Date.now() - new Date(info.createdAt).getTime() > ROOM_TTL_MS)
        return json(410, { error: 'expired' });
      const { data } = await client.getThreads({ roomId: room });
      return json(200, { data });
    } catch (err) {
      console.error('[threads] upstream error:', err instanceof Error ? err.message : err);
      return json(502, { error: 'upstream' });
    }
  };
}
