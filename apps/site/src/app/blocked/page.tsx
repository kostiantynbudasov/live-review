/** Sent with `frame-ancestors 'none'` (next.config.ts) to demo the review app's Blocked state (SPEC §7.4). */
export default function Blocked() {
  return (
    <main className="mx-auto max-w-[640px] p-12">
      <h1 className="text-3xl font-bold">This page refuses to be framed</h1>
      <p className="mt-4 text-neutral-600">
        It answers with <code>Content-Security-Policy: frame-ancestors &apos;none&apos;</code>, like
        a page a customer never meant to be embedded. The review app shows its Blocked state for it.
      </p>
    </main>
  );
}
