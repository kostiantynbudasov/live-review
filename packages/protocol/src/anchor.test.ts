import { describe, expect, it } from 'vitest';
import {
  classifyAnchor,
  createAnchor,
  hitTest,
  resolveAnchor,
  round4,
  scrollTargetFor,
  type MeasuredSlice,
  type PageMetrics,
} from './anchor';

const page: PageMetrics = { scrollX: 0, scrollY: 100, docWidth: 1000, docHeight: 4000 };
const slice = (
  sliceId: string,
  rect: MeasuredSlice['rect'],
  extra: Partial<MeasuredSlice> = {},
): MeasuredSlice => ({
  sliceId,
  status: 'visible',
  positioning: 'flow',
  rect,
  ...extra,
});

const hero = slice('hero$a', { left: 0, top: 0, width: 1000, height: 600 });
const nav = slice(
  'nav_bar$b',
  { left: 0, top: 0, width: 1000, height: 64 },
  { positioning: 'sticky' },
);
const card = slice('card_grid$c', { left: 100, top: 100, width: 200, height: 200 });
const slices = new Map([hero, nav, card].map((s) => [s.sliceId, s]));

describe('[spec 10.1] creating an anchor', () => {
  it('hit-test prefers the pinned layer over flow slices', () => {
    expect(hitTest({ x: 500, y: 30 }, [hero, nav])?.sliceId).toBe('nav_bar$b');
  });

  it('hit-test picks the innermost (smallest) of overlapping flow slices', () => {
    expect(hitTest({ x: 150, y: 150 }, [hero, card])?.sliceId).toBe('card_grid$c');
  });

  it('ignores hidden and unlocatable slices and slices without a box', () => {
    const hidden = slice('h', { left: 0, top: 0, width: 1000, height: 1000 }, { status: 'hidden' });
    const unlocatable = slice('u', null, { status: 'unlocatable' });
    expect(hitTest({ x: 5, y: 5 }, [hidden, unlocatable])).toBeNull();
  });

  it('builds a slice anchor with ratios clamped to [0, 1] and rounded to 4 decimals', () => {
    const anchor = createAnchor({ x: 166.6667, y: 300 }, [hero], page);
    expect(anchor).toEqual({ kind: 'slice', sliceId: 'hero$a', xRatio: 0.1667, yRatio: 0.5 });
  });

  it('falls back to a page anchor outside every slice', () => {
    expect(createAnchor({ x: 500, y: 700 }, [hero], page)).toEqual({
      kind: 'page',
      xRatio: 0.5,
      yRatio: 0.2,
    });
  });

  it('round4 rounds half away from the smaller value', () => {
    expect(round4(0.12345)).toBe(0.1235);
    expect(round4(1)).toBe(1);
  });
});

describe('[spec 10.3] resolving an anchor', () => {
  const inHero = { kind: 'slice', sliceId: 'hero$a', xRatio: 0.5, yRatio: 0.5 } as const;

  it('visible slice → drawn at the ratio point', () => {
    expect(resolveAnchor(inHero, slices, true, page)).toMatchObject({
      state: 'drawn',
      point: { x: 500, y: 300 },
    });
  });

  it('drawn points are clamped inside the box inset by the pin radius', () => {
    const edge = { kind: 'slice', sliceId: 'hero$a', xRatio: 1, yRatio: 0 } as const;
    expect(resolveAnchor(edge, slices, true, page, 14)).toMatchObject({
      state: 'drawn',
      point: { x: 986, y: 14 },
    });
  });

  it('hidden slice → hidden, never approximate', () => {
    const map = new Map([['hero$a', slice('hero$a', null, { status: 'hidden' })]]);
    expect(resolveAnchor(inHero, map, true, page)).toEqual({ state: 'hidden' });
  });

  it('unlocatable slice → unplaced, with no point: there is no page fallback (§10.3)', () => {
    const map = new Map([['hero$a', slice('hero$a', null, { status: 'unlocatable' })]]);
    expect(resolveAnchor(inHero, map, true, page)).toEqual({ state: 'unplaced' });
    // The fifth parameter is the pin radius now; nothing after `page` can supply a position.
    expect(resolveAnchor(inHero, map, true, page, 14)).toEqual({ state: 'unplaced' });
  });

  it('missing slice → orphaned once settled, pending before (the settled gate)', () => {
    const gone = { kind: 'slice', sliceId: 'mixed_cards$zz', xRatio: 0.5, yRatio: 0.5 } as const;
    expect(resolveAnchor(gone, slices, true, page)).toEqual({ state: 'orphaned' });
    expect(resolveAnchor(gone, slices, false, page)).toEqual({ state: 'pending' });
  });

  it('page anchor → approximate at the page ratio point minus scroll', () => {
    expect(resolveAnchor({ kind: 'page', xRatio: 0.5, yRatio: 0.2 }, slices, true, page)).toEqual({
      state: 'approximate',
      point: { x: 500, y: 700 },
    });
  });
});

describe('[spec 10.5] classifying for the sidebar', () => {
  const statuses = new Map([
    ['hero$a', 'visible' as const],
    ['h', 'hidden' as const],
    ['u', 'unlocatable' as const],
  ]);
  it('maps statuses to states without rects', () => {
    const at = (sliceId: string) => ({ kind: 'slice', sliceId, xRatio: 0, yRatio: 0 }) as const;
    expect(classifyAnchor(at('hero$a'), statuses, true)).toBe('drawn');
    expect(classifyAnchor(at('h'), statuses, true)).toBe('hidden');
    expect(classifyAnchor(at('u'), statuses, true)).toBe('unplaced');
    expect(classifyAnchor(at('gone'), statuses, true)).toBe('orphaned');
    expect(classifyAnchor(at('gone'), statuses, false)).toBe('pending');
    expect(classifyAnchor({ kind: 'page', xRatio: 0, yRatio: 0 }, statuses, true)).toBe(
      'approximate',
    );
  });
});

describe('[spec 9.6] scroll-to', () => {
  it('lands a flow pin at 40% of the viewport plus the sticky inset, and never scrolls for pinned slices', () => {
    const drawn = resolveAnchor(
      { kind: 'slice', sliceId: 'hero$a', xRatio: 0.5, yRatio: 0.5 },
      slices,
      true,
      page,
    );
    expect(scrollTargetFor(drawn, 900, 64, 1000)).toBe(1000 + 300 - 64 - 360);
    expect(scrollTargetFor(drawn, 900, 64, 0)).toBe(0);
    const onNav = resolveAnchor(
      { kind: 'slice', sliceId: 'nav_bar$b', xRatio: 0.5, yRatio: 0.5 },
      slices,
      true,
      page,
    );
    expect(scrollTargetFor(onNav, 900, 64, 100)).toBeNull();
    expect(scrollTargetFor({ state: 'orphaned' }, 900, 0, 0)).toBeNull();
  });
});
