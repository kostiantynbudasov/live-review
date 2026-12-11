/** The browser side of `POST /api/liveblocks-auth` (SPEC §11.2, §12.1). */
import type { UserId } from '../config';
import { failureForError, type RoomFailure } from './presence';

export type AuthOutcome =
  | { kind: 'live'; token: string }
  /** No key on the server: the room runs in this tab only. */
  | { kind: 'local' }
  | { kind: 'failed'; failure: RoomFailure };

/** Maps the endpoint's answer to what the room should do; pure, tested without a network. */
export function authOutcome(status: number, body: unknown): AuthOutcome {
  const token =
    typeof body === 'object' && body !== null ? (body as { token?: unknown }).token : undefined;
  if (status === 200 && typeof token === 'string') return { kind: 'live', token };
  if (status === 503) return { kind: 'local' };
  if (status === 410) return { kind: 'failed', failure: 'expired' };
  return { kind: 'failed', failure: 'unknown' };
}

const inflight = new Map<string, Promise<AuthOutcome>>();

/** One request per room and user at a time: StrictMode's double effect must not create two rooms. */
export function probeAuth(
  room: string,
  as: UserId,
  fetchImpl: typeof fetch = fetch,
): Promise<AuthOutcome> {
  const key = `${room}|${as}`;
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = probeOnce(room, as, fetchImpl).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

async function probeOnce(room: string, as: UserId, fetchImpl: typeof fetch): Promise<AuthOutcome> {
  try {
    const res = await fetchImpl('/api/liveblocks-auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ room, as }),
    });
    const body: unknown = await res.json().catch(() => null);
    return authOutcome(res.status, body);
  } catch {
    return { kind: 'failed', failure: 'unknown' };
  }
}

/**
 * How long the probe's token answers every auth ask without the network. At room start the SDK
 * asks once per scope (`room` for the WebSocket, `comments` for threads) before its own ID-token
 * cache has filled; without this window the second ask was a second `POST /api/liveblocks-auth`,
 * in production too (SPEC §11.2). Later the SDK calls back only when its cache misses (token
 * expiry), and that ask fetches.
 */
export const TOKEN_REUSE_MS = 10_000;

/** `LiveblocksProvider`'s `authEndpoint`: the probe's token for the first seconds, then a fetch per ask. */
export function authEndpointFor(
  as: UserId,
  firstToken: string | null,
  now: () => number = Date.now,
) {
  const issued = now();
  return async (room?: string) => {
    if (firstToken && now() - issued < TOKEN_REUSE_MS) return { token: firstToken };
    const outcome = await probeAuth(room ?? '', as);
    if (outcome.kind === 'live') return { token: outcome.token };
    return {
      error: 'forbidden' as const,
      reason: outcome.kind === 'local' ? 'local' : outcome.failure,
    };
  };
}

/**
 * What a Liveblocks room error means for the room (SPEC §12.1, §11.5). 4005 is a full room. -1
 * is the SDK giving up for good, most often because the `authEndpoint` refused a re-auth after
 * start; the error carries no status, only free text, so the server is asked: 410 means the room
 * expired. Anything else (`null`) leaves the room up, and its `disconnected` status shows the red
 * bar with Retry.
 */
export async function failureForRoomError(
  err: { context: { type: string; code?: unknown } },
  room: string,
  as: UserId,
  fetchImpl: typeof fetch = fetch,
): Promise<RoomFailure | null> {
  const known = failureForError(err);
  if (known) return known;
  if (err.context.type !== 'ROOM_CONNECTION_ERROR' || err.context.code !== -1) return null;
  const outcome = await probeAuth(room, as, fetchImpl);
  return outcome.kind === 'failed' && outcome.failure === 'expired' ? 'expired' : null;
}
