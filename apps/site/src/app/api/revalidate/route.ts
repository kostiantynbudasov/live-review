/**
 * `POST /api/revalidate` (SPEC §14.2; §7.8): Prismic's publish webhook. Prismic sends the
 * webhook's secret as the `secret` field of the JSON body (`null` when none is configured); it is
 * compared with `PRISMIC_WEBHOOK_SECRET` in constant time. No secret configured means nobody
 * matches, so the route can never be used to drop the cache unauthenticated.
 */
import { timingSafeEqual } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';

function secretMatches(given: unknown, secret: string | undefined): boolean {
  if (!secret || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const given = typeof body === 'object' && body !== null ? Reflect.get(body, 'secret') : undefined;
  if (!secretMatches(given, process.env.PRISMIC_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  revalidateTag('prismic', 'max');

  return NextResponse.json({ revalidated: true, now: Date.now() });
}
