/**
 * Simulated edit, server side (ADR-003): `?order=<ids>` renders the page's own slices in that
 * order or subset. Ids not in the document are dropped; the list is capped at 200.
 */
export function parseOrder(param: string | string[] | undefined): string[] | null {
  if (typeof param !== 'string' || param === '') return null;
  return param.split(',').filter(Boolean).slice(0, 200);
}

export function applyOrder<T extends { id: string }>(
  slices: readonly T[],
  param: string | string[] | undefined,
): T[] {
  const ids = parseOrder(param);
  if (!ids) return [...slices];
  const byId = new Map(slices.map((s) => [s.id, s]));
  const out: T[] = [];
  for (const id of ids) {
    const s = byId.get(id);
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export function orderParam(sliceIds: readonly string[] | null): string | null {
  return sliceIds ? sliceIds.join(',') : null;
}
