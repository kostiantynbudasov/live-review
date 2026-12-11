import { loadEnv } from 'vite';
import { clientFromEnv, createAuthHandler } from './auth.js';
import { createThreadsHandler } from './threads.js';

/**
 * The dev-server flavour of the handlers. Reads the repository-root `.env` here, inside
 * `server/`, the one folder besides `api/` allowed to touch the secret (AGENTS.md).
 */
export async function devHandlers(mode: string, rootDir: string) {
  const env = { ...process.env, ...loadEnv(mode, rootDir, '') };
  const client = await clientFromEnv(env);
  return {
    '/api/liveblocks-auth': createAuthHandler({ client }),
    '/api/threads': createThreadsHandler({ client }),
  };
}
