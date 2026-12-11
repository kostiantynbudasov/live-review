/**
 * `GET /api/cleanup` (SPEC §11.1, §14.2; §11.8): the second place the 24 h room TTL is
 * enforced. Vercel Cron calls it once a day with `Authorization: Bearer $CRON_SECRET`; it pages
 * through the `lr-demo:` rooms and deletes those older than `ROOM_TTL_MS`, the same bound the
 * auth handler answers 410 for. Like the other handlers it never rejects: every outcome is an
 * HTTP status, and a single room that refuses to be deleted is counted, not fatal.
 */
import { timingSafeEqual } from 'node:crypto';
import { ROOM_ID, ROOM_TTL_MS } from './auth.js';

/** The slice of `@liveblocks/node`'s client the sweep needs; tests pass a fake. */
export interface CleanupClientLike {
  getRooms(params: {
    query: string;
    limit?: number;
    startingAfter?: string;
  }): Promise<{ nextCursor: string | null; data: { id: string; createdAt: Date | string }[] }>;
  deleteRoom(roomId: string): Promise<void>;
}

export interface CleanupDeps {
  /** `null` when `LIVEBLOCKS_SECRET_KEY` is missing or unusable (SPEC §11.7). */
  client: CleanupClientLike | null;
  /** `CRON_SECRET`; `undefined` means nobody is let in, so the cron can never run unauthenticated. */
  cronSecret: string | undefined;
  now?: () => number;
}

/** Only rooms this app creates (§11.1 id shape); the query is a prefix filter, this is the proof. */
const ROOM_QUERY = 'roomId^"lr-demo:"';
const PAGE_SIZE = 100;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/**
 * `Authorization: Bearer <secret>`, compared in constant time so the answer's timing says nothing
 * about how much of a guess was right. No secret configured means nobody matches.
 */
function bearerMatches(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function createCleanupHandler(deps: CleanupDeps): (request: Request) => Promise<Response> {
  const now = deps.now ?? Date.now;
  return async (request) => {
    if (request.method !== 'GET') return json(405, { error: 'method' });
    if (!bearerMatches(request.headers.get('authorization'), deps.cronSecret))
      return json(401, { error: 'unauthorized' });
    if (!deps.client) return json(503, { error: 'no-key' });

    const counts = { scanned: 0, deleted: 0, kept: 0, failed: 0 };
    let startingAfter: string | undefined;
    try {
      do {
        const page = await deps.client.getRooms({
          query: ROOM_QUERY,
          limit: PAGE_SIZE,
          ...(startingAfter ? { startingAfter } : {}),
        });
        for (const room of page.data) {
          counts.scanned += 1;
          const age = now() - new Date(room.createdAt).getTime();
          if (!ROOM_ID.test(room.id) || !(age > ROOM_TTL_MS)) {
            counts.kept += 1;
            continue;
          }
          try {
            await deps.client.deleteRoom(room.id);
            counts.deleted += 1;
          } catch (err) {
            counts.failed += 1;
            console.error(
              `[cleanup] could not delete ${room.id}:`,
              err instanceof Error ? err.message : err,
            );
          }
        }
        startingAfter = page.nextCursor ?? undefined;
      } while (startingAfter);
    } catch (err) {
      console.error('[cleanup] upstream error:', err instanceof Error ? err.message : err);
      return json(502, { error: 'upstream' });
    }
    return json(200, counts);
  };
}
