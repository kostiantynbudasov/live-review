import { clientFromEnv, createAuthHandler } from '../server/auth.js';

// Vercel Function (Web handler): the same code the Vite dev plugin mounts (SPEC §11.2).
export async function POST(request: Request): Promise<Response> {
  const handler = createAuthHandler({ client: await clientFromEnv(process.env) });
  return handler(request);
}
