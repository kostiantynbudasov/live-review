/**
 * Anchor math (SPEC §10). Pure functions shared by the overlay (pixels) and the review app
 * (states for the sidebar). No DOM access here: callers pass measured rects.
 */
import type { Anchor, Positioning, SliceStatus } from './messages';

/** A box in the iframe's viewport coordinates, CSS px (SPEC §9.4). */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What the overlay knows about one slice instance after a measure. */
export interface MeasuredSlice {
  sliceId: string;
  status: SliceStatus;
  positioning: Positioning;
  /** `null` when the slice has no box (hidden or unlocatable). */
  rect: Rect | null;
}

/** Scroll offsets and document size, for `page` anchors (SPEC §9.4). */
export interface PageMetrics {
  scrollX: number;
  scrollY: number;
  docWidth: number;
  docHeight: number;
}

export interface Point {
  x: number;
  y: number;
}

export const PIN_RADIUS = 14;

export function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

/** Ratios travel rounded to 4 decimals: stable equality and smaller presence updates (SPEC §10.1). */
export function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function area(r: Rect): number {
  return r.width * r.height;
}

function contains(r: Rect, p: Point): boolean {
  return p.x >= r.left && p.x <= r.left + r.width && p.y >= r.top && p.y <= r.top + r.height;
}

function isPinned(s: MeasuredSlice): boolean {
  return s.positioning !== 'flow';
}

/**
 * The topmost slice under a point: pinned layer first, then flow; among overlapping flow slices
 * the smallest area wins (innermost). Only visible slices with a box take part (SPEC §10.1).
 */
export function hitTest(point: Point, slices: readonly MeasuredSlice[]): MeasuredSlice | null {
  let best: MeasuredSlice | null = null;
  for (const s of slices) {
    if (s.status !== 'visible' || !s.rect || !contains(s.rect, point)) continue;
    if (!best) {
      best = s;
      continue;
    }
    const pinnedWins = isPinned(s) && !isPinned(best);
    const bothSameLayer = isPinned(s) === isPinned(best);
    if (pinnedWins || (bothSameLayer && area(s.rect) < area(best.rect as Rect))) best = s;
  }
  return best;
}

/** Ratios of a point inside a rect, clamped to [0, 1] and rounded. */
export function ratiosIn(point: Point, rect: Rect): { xRatio: number; yRatio: number } {
  return {
    xRatio: round4(clamp01(rect.width > 0 ? (point.x - rect.left) / rect.width : 0)),
    yRatio: round4(clamp01(rect.height > 0 ? (point.y - rect.top) / rect.height : 0)),
  };
}

/** Builds the anchor for a viewport point: in the slice under it, else in the page (SPEC §10.1, §9.4). */
export function createAnchor(
  point: Point,
  slices: readonly MeasuredSlice[],
  page: PageMetrics,
): Anchor {
  const hit = hitTest(point, slices);
  if (hit?.rect) return { kind: 'slice', sliceId: hit.sliceId, ...ratiosIn(point, hit.rect) };
  return {
    kind: 'page',
    xRatio: round4(clamp01(page.docWidth > 0 ? (point.x + page.scrollX) / page.docWidth : 0)),
    yRatio: round4(clamp01(page.docHeight > 0 ? (point.y + page.scrollY) / page.docHeight : 0)),
  };
}

export type Resolution =
  | { state: 'drawn'; point: Point; rect: Rect; positioning: Positioning }
  | { state: 'approximate'; point: Point }
  | { state: 'hidden' }
  | { state: 'unplaced' }
  | { state: 'orphaned' }
  | { state: 'pending' };

export type ResolutionState = Resolution['state'];

function pointInRect(anchor: { xRatio: number; yRatio: number }, rect: Rect, inset: number): Point {
  const x = rect.left + anchor.xRatio * rect.width;
  const y = rect.top + anchor.yRatio * rect.height;
  const minX = rect.left + inset;
  const maxX = rect.left + rect.width - inset;
  const minY = rect.top + inset;
  const maxY = rect.top + rect.height - inset;
  return {
    x: maxX > minX ? Math.min(Math.max(x, minX), maxX) : rect.left + rect.width / 2,
    y: maxY > minY ? Math.min(Math.max(y, minY), maxY) : rect.top + rect.height / 2,
  };
}

function pointFromPage(anchor: { xRatio: number; yRatio: number }, page: PageMetrics): Point {
  return {
    x: anchor.xRatio * page.docWidth - page.scrollX,
    y: anchor.yRatio * page.docHeight - page.scrollY,
  };
}

/**
 * Resolves an anchor against the current slice list (SPEC §10.3). The overlay passes measured
 * rects and gets pixels; the review app passes rect-less statuses and reads only `state`.
 */
export function resolveAnchor(
  anchor: Anchor,
  slices: ReadonlyMap<string, MeasuredSlice>,
  settled: boolean,
  page: PageMetrics,
  pinRadius: number = PIN_RADIUS,
): Resolution {
  if (anchor.kind === 'page') {
    return { state: 'approximate', point: pointFromPage(anchor, page) };
  }
  const s = slices.get(anchor.sliceId);
  if (!s) return settled ? { state: 'orphaned' } : { state: 'pending' };
  if (s.status === 'visible' && s.rect) {
    return {
      state: 'drawn',
      point: pointInRect(anchor, s.rect, pinRadius),
      rect: s.rect,
      positioning: s.positioning,
    };
  }
  if (s.status === 'hidden') return { state: 'hidden' };
  return { state: 'unplaced' };
}

/** The sidebar's view of a thread anchor: no pixels, only the §10.3 state (SPEC §10.5). */
export function classifyAnchor(
  anchor: Anchor,
  statuses: ReadonlyMap<string, SliceStatus>,
  settled: boolean,
): ResolutionState {
  if (anchor.kind === 'page') return 'approximate';
  const status = statuses.get(anchor.sliceId);
  if (status === undefined) return settled ? 'orphaned' : 'pending';
  if (status === 'visible') return 'drawn';
  if (status === 'hidden') return 'hidden';
  return 'unplaced';
}

/** Where to scroll so a pin lands at 40% of the viewport height plus the sticky inset (SPEC §9.6). */
export function scrollTargetFor(
  resolution: Resolution,
  viewportHeight: number,
  topInset: number,
  scrollY: number,
): number | null {
  if (resolution.state !== 'drawn' && resolution.state !== 'approximate') return null;
  if (resolution.state === 'drawn' && resolution.positioning !== 'flow') return null;
  return Math.max(0, scrollY + resolution.point.y - topInset - viewportHeight * 0.4);
}
