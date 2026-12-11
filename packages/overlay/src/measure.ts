/**
 * Measuring (SPEC §9.2): the union of non-empty client rects, in iframe viewport coordinates.
 * Reads only; never writes to the site.
 */
import type { Rect, SliceStatus } from '@live-review/protocol';
import type { DiscoveredSlice } from './slices';

export function unionRects(rects: Iterable<DOMRectReadOnly>): Rect | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const r of rects) {
    if (r.width <= 0 || r.height <= 0) continue; // zero-area boxes do not count
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  if (left === Infinity) return null;
  return { left, top, width: right - left, height: bottom - top };
}

export interface Measured {
  rect: Rect | null;
  status: SliceStatus;
}

export interface MeasureContext {
  viewportHeight: number;
  docHeight: number;
}

/**
 * Sanity check for markers that drifted apart (SPEC §9.7 step 3): a range box taller than three
 * viewports and most of the document is probably wrapping unrelated content. No box beats a
 * wrong box.
 */
export function isImplausible(rect: Rect, ctx: MeasureContext): boolean {
  return rect.height > 3 * ctx.viewportHeight && rect.height > 0.8 * ctx.docHeight;
}

export function measureSlice(slice: DiscoveredSlice, ctx: MeasureContext): Measured {
  if (slice.via === 'attribute') {
    const rect = unionRects(slice.elements.map((el) => el.getBoundingClientRect()));
    return rect ? { rect, status: 'visible' } : { rect: null, status: 'hidden' };
  }
  const range = slice.range;
  if (!range || range.collapsed) return { rect: null, status: 'unlocatable' };
  const rect = unionRects(range.getClientRects());
  if (!rect) return { rect: null, status: 'hidden' };
  if (isImplausible(rect, ctx)) return { rect: null, status: 'unlocatable' };
  return { rect, status: 'visible' };
}
