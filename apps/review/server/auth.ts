/**
 * `POST /api/liveblocks-auth` (SPEC §11.2): a Web-standard handler shared by the Vite dev plugin
 * and the Vercel function. Validates the room id and the fake user, creates the room if needed,
 * enforces the 24 h TTL and returns a Liveblocks ID token. The only place that reads the secret.
 * It never rejects: every failure is an HTTP status the client can map (SPEC §12.1).
 */
import type { Liveblocks } from '@liveblocks/node';
import { z } from 'zod/mini';
import { ROOM_ID } from '../src/landing/room-id.js';
import { USERS } from '../src/users.js';

export { ROOM_ID };
export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;

const bodySchema = z.object({
  room: z.string().check(z.maxLength(64)),
  as: z.literal(['anna', 'boris']),
});

/** The slice of `@liveblocks/node`'s client the handler needs; tests pass a fake. */
export interface LiveblocksLike {
  getOrCreateRoom(
    roomId: string,
    params: { defaultAccesses: ['room:write']; metadata: Record<string, string> },
  ): Promise<{ createdAt: Date | string }>;
  identifyUser(
    userId: string,
    options: { userInfo: { name: string; color: string; avatar: string } },
  ): Promise<{ status: number; body: string }>;
}

export interface AuthDeps {
  /** `null` when `LIVEBLOCKS_SECRET_KEY` is missing or unusable: the app then runs in local mode (SPEC §11.7). */
  client: LiveblocksLike | null;
  now?: () => number;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export function createAuthHandler(deps: AuthDeps): (request: Request) => Promise<Response> {
  const now = deps.now ?? Date.now;
  return async (request) => {
    if (request.method !== 'POST') return json(405, { error: 'method' });
    if (!deps.client)
      return json(503, { error: 'no-key', message: 'Liveblocks is not configured on this server' });
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return json(400, { error: 'body' });
    }
    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success || !ROOM_ID.test(parsed.data.room)) return json(400, { error: 'room' });
    const { room, as } = parsed.data;
    try {
      const info = await deps.client.getOrCreateRoom(room, {
        defaultAccesses: ['room:write'],
        metadata: { app: 'live-review' },
      });
      if (now() - new Date(info.createdAt).getTime() > ROOM_TTL_MS)
        return json(410, { error: 'expired' });
      const { name, color, avatar } = USERS[as];
      const result = await deps.client.identifyUser(as, { userInfo: { name, color, avatar } });
      return new Response(result.body, {
        status: result.status,
        headers: { 'content-type': 'application/json' },
      });
    } catch (err) {
      // A revoked key, another project's key, or no network: an answer, never a crash.
      console.error('[liveblocks-auth] upstream error:', err instanceof Error ? err.message : err);
      return json(502, { error: 'upstream' });
    }
  };
}

/** Builds the real client from the environment; `null` without a usable key. Never throws. */
export async function clientFromEnv(
  env: Record<string, string | undefined>,
): Promise<Liveblocks | null> {
  const secret = env.LIVEBLOCKS_SECRET_KEY?.trim();
  if (!secret || secret.includes('xxxx')) return null;
  if (!secret.startsWith('sk_')) {
    console.error(
      '[liveblocks-auth] LIVEBLOCKS_SECRET_KEY must be the secret (sk_…) key, not the public one; running in local mode',
    );
    return null;
  }
  try {
    const { Liveblocks } = await import('@liveblocks/node');
    return new Liveblocks({ secret });
  } catch (err) {
    console.error(
      '[liveblocks-auth] the key was refused:',
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}
