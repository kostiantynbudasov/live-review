import { clientFromEnv } from '../server/auth.js';
import { createThreadsHandler } from '../server/threads.js';

// Vercel Function (Web handler): the same code the Vite dev plugin mounts (SPEC §11.6).
export async function GET(request: Request): Promise<Response> {
  const client = await clientFromEnv(process.env);
  return createThreadsHandler({ client })(request);
}
