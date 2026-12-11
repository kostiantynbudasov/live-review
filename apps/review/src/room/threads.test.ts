import type { SliceInfo } from '@live-review/protocol';
import { createThread, pinsFor, sections, THREAD_CAP } from './threads';

const slice = (sliceId: string, status: SliceInfo['status'] = 'visible'): SliceInfo => ({
  sliceId,
  sliceType: sliceId.split('$')[0]!,
  index: 0,
  status,
  positioning: 'flow',
  via: 'attribute',
});
const base = {
  author: 'anna' as const,
  body: 'Swap the stat for a quote',
  pageKey: '/',
  viewportWidth: 1440,
};
const onMixed = createThread(
  [],
  {
    ...base,
    anchor: { kind: 'slice', sliceId: 'mixed_cards$1', xRatio: 0.5, yRatio: 0.5 },
    sliceType: 'mixed_cards',
  },
  1,
);
const onAbout = createThread(
  [onMixed],
  {
    ...base,
    pageKey: '/about',
    anchor: { kind: 'slice', sliceId: 'card_grid$9', xRatio: 0.5, yRatio: 0.5 },
    sliceType: 'card_grid',
  },
  2,
);

describe('[spec 10.5] orphan classification for the sidebar', () => {
  it('lists a thread as open while its slice is present, orphaned once it is gone from a settled list', () => {
    const present = sections([onMixed], '/', [slice('mixed_cards$1')], true);
    expect(present.open.map((t) => t.id)).toEqual([onMixed.id]);
    const gone = sections([onMixed], '/', [slice('hero$0')], true);
    expect(gone.orphaned.map((t) => [t.id, t.sliceType])).toEqual([[onMixed.id, 'mixed_cards']]);
  });

  it('does not orphan before the slice list has settled, nor when the slice is only hidden', () => {
    expect(sections([onMixed], '/', [], false).open.map((t) => t.state)).toEqual(['pending']);
    expect(
      sections([onMixed], '/', [slice('mixed_cards$1', 'hidden')], true).open.map((t) => t.state),
    ).toEqual(['hidden']);
  });

  it('[spec 10.3] lists a thread whose slice is on the page but unlocatable as open and unplaced, not approximate', () => {
    const s = sections([onMixed], '/', [slice('mixed_cards$1', 'unlocatable')], true);
    expect(s.open.map((t) => t.state)).toEqual(['unplaced']);
    expect(s.orphaned).toEqual([]);
  });

  it('filters threads by pageKey before classifying, so another page never produces false orphans', () => {
    const s = sections([onMixed, onAbout], '/', [slice('mixed_cards$1')], true);
    expect(s.orphaned).toEqual([]);
    expect(s.open).toHaveLength(1);
  });

  it('puts resolved threads in their own section', () => {
    const s = sections([{ ...onMixed, resolved: true }], '/', [slice('mixed_cards$1')], true);
    expect(s.resolved).toHaveLength(1);
    expect(s.open).toEqual([]);
  });
});

describe('[spec 12.2] pins for the overlay', () => {
  it('names and colours pins after their author and number, and marks the selected one', () => {
    const s = sections([onMixed], '/', [slice('mixed_cards$1')], true);
    expect(pinsFor(s, onMixed.id)).toEqual([
      {
        threadId: onMixed.id,
        anchor: { kind: 'slice', sliceId: 'mixed_cards$1', xRatio: 0.5, yRatio: 0.5 },
        label: 'Thread 1 by Anna',
        badge: 'A1',
        color: '#d9480f',
        resolved: false,
        selected: true,
      },
    ]);
  });
  it('caps a room at 10 threads (SPEC §12.1)', () => {
    expect(THREAD_CAP).toBe(10);
  });
});
