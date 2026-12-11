import type { SliceInfo, ThreadMetadata } from '@live-review/protocol';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Sidebar } from './Sidebar';
import { sections, type LocalThread } from './threads';

// No layout is measured here: the sidebar is rendered to markup and read as text (ADR-004).
const slice = (sliceId: string, status: SliceInfo['status']): SliceInfo => ({
  sliceId,
  sliceType: sliceId.split('$')[0]!,
  index: 0,
  status,
  positioning: 'flow',
  via: 'markers',
});
// Threads as production stores them today: their metadata still carries the retired page ratios.
type AnchorFields = Pick<
  ThreadMetadata,
  'anchorKind' | 'sliceId' | 'sliceType' | 'xRatio' | 'yRatio'
>;
function thread(n: number, anchor: AnchorFields): LocalThread {
  const stored = { pageKey: '/', viewportWidth: 1440, pageXRatio: 0.5, pageYRatio: 0.1, ...anchor };
  return {
    id: `t${n}`,
    number: n,
    author: 'anna',
    body: 'Check this',
    createdAt: n,
    resolved: false,
    metadata: stored,
  };
}
const onSlice = thread(1, {
  anchorKind: 'slice',
  sliceId: 'mixed_cards$1',
  sliceType: 'mixed_cards',
  xRatio: 0.5,
  yRatio: 0.5,
});
const onFooter = thread(2, {
  anchorKind: 'page',
  sliceId: '',
  sliceType: '',
  xRatio: 0.5,
  yRatio: 0.98,
});

function metaLines(slices: SliceInfo[]): Record<string, string> {
  const views = sections([onSlice, onFooter], '/', slices, true);
  const html = renderToStaticMarkup(
    createElement(Sidebar, {
      views,
      selectedThreadId: null,
      onSelect: () => {},
      onResolve: () => {},
      onReattach: () => {},
      connected: true,
      saveError: null,
      pageKey: '/',
    }),
  );
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return Object.fromEntries(
    [...doc.querySelectorAll('article')].map((a) => [
      a.getAttribute('aria-label'),
      a.querySelector('.meta')!.textContent!,
    ]),
  );
}

describe('[spec 10.3] the sidebar meta line', () => {
  it('reads "Can\'t locate on this page" for a thread whose slice is unlocatable', () => {
    const meta = metaLines([slice('mixed_cards$1', 'unlocatable')]);
    expect(meta['Thread 1 by Anna']).toMatch(/^Can't locate on this page · /);
  });

  it('[spec 10.6] still reads "Approximate position" for a thread outside every slice', () => {
    const meta = metaLines([slice('mixed_cards$1', 'visible')]);
    expect(meta['Thread 2 by Anna']).toMatch(/^Approximate position · /);
    expect(meta['Thread 1 by Anna']).not.toMatch(/Approximate|Can't locate/);
  });
});
