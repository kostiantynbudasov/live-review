/** Simulated edit (SPEC §7.6, ADR-003): a reordered subset of the published slice ids, or null. */

export type Order = readonly string[] | null;

export function currentOrder(published: readonly string[], simulated: Order): string[] {
  return simulated ? simulated.filter((id) => published.includes(id)) : [...published];
}

function move(order: string[], id: string, delta: number): string[] {
  const i = order.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const next = [...order];
  next.splice(i, 1);
  next.splice(j, 0, id);
  return next;
}

export function moveUp(published: readonly string[], simulated: Order, id: string): string[] {
  return move(currentOrder(published, simulated), id, -1);
}
export function moveDown(published: readonly string[], simulated: Order, id: string): string[] {
  return move(currentOrder(published, simulated), id, 1);
}
export function remove(published: readonly string[], simulated: Order, id: string): string[] {
  return currentOrder(published, simulated).filter((x) => x !== id);
}

/**
 * The site renders its published order whenever its URL carries no `order` parameter (ADR-003,
 * ADR-007), so a slice list reported from such a URL is the published order of that page. Kept per
 * page key, it still holds a slice that a simulated Remove has taken out of the DOM.
 */
const ORDER_PARAM = 'order'; // apps/site/src/app/page.tsx reads the same parameter
export type PublishedOrders = Readonly<Record<string, readonly string[]>>;

export function rememberPublished(
  seen: PublishedOrders,
  report: { href: string; slices: readonly { sliceId: string; index: number }[] },
): PublishedOrders {
  const url = new URL(report.href);
  // An empty list is a frame measured before any slice was found, not a published order.
  if (url.searchParams.has(ORDER_PARAM) || report.slices.length === 0) return seen;
  const ids = [...report.slices].sort((a, b) => a.index - b.index).map((s) => s.sliceId);
  if (seen[url.pathname]?.join() === ids.join()) return seen;
  return { ...seen, [url.pathname]: ids };
}

/** The "•" on Simulated edit: the page is meant to show an order other than the published one. */
export function isSimulated(published: readonly string[], order: Order): boolean {
  return order !== null && currentOrder(published, order).join() !== published.join();
}
