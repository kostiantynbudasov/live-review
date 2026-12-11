'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { orderParam } from './order';

/**
 * Simulated edit, client side (ADR-003): the overlay re-dispatches `lr:demo-set-order` as a
 * same-document event; the page re-renders on the server through `?order=`.
 */
export function DemoOrderListener() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    const onOrder = (e: Event) => {
      const detail = (e as CustomEvent<{ sliceIds?: unknown }>).detail;
      const ids = Array.isArray(detail?.sliceIds)
        ? detail.sliceIds.filter((x): x is string => typeof x === 'string')
        : null;
      const param = orderParam(ids);
      // Only the `order` parameter changes; a previewed page keeps its own query string, and a
      // reconnect that sends the same (or no) order touches nothing.
      const search = new URLSearchParams(location.search);
      if ((search.get('order') ?? null) === param) return;
      if (param) search.set('order', param);
      else search.delete('order');
      const qs = search.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    };
    window.addEventListener('live-review:demo-order', onOrder);
    return () => window.removeEventListener('live-review:demo-order', onOrder);
  }, [router, pathname]);
  return null;
}
