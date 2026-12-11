/** The fake analytics endpoint (SPEC §7.5): a no-op 204 that logs in dev. */
export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'production') {
    const body = await request.text().catch(() => '');
    console.info('[analytics]', body.slice(0, 200));
  }
  return new Response(null, { status: 204 });
}
