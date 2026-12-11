import { clientFromEnv } from '../server/auth.js';
import { createCleanupHandler } from '../server/cleanup.js';

// Vercel Function (Web handler) called by the daily cron in vercel.json (SPEC §11.1, §14.2).
// Vercel sends `Authorization: Bearer $CRON_SECRET` itself when the env var is set.
export async function GET(request: Request): Promise<Response> {
  const client = await clientFromEnv(process.env);
  return createCleanupHandler({ client, cronSecret: process.env.CRON_SECRET })(request);
}
