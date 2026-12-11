import attributeBeatsMarkers from '../../../tests/fixtures/harness/attribute-beats-markers.html?raw';
import hiddenSlice from '../../../tests/fixtures/harness/hidden-slice.html?raw';
import markersInSiblingParents from '../../../tests/fixtures/harness/markers-in-sibling-parents.html?raw';
import pageSizedGap from '../../../tests/fixtures/harness/page-sized-gap.html?raw';
import tableMovedMarkers from '../../../tests/fixtures/harness/table-moved-markers.html?raw';
import twoRootFragment from '../../../tests/fixtures/harness/two-root-fragment.html?raw';
import { measureSlice, type MeasureContext } from './measure';
import { discoverSlices } from './slices';

function mount(html: string) {
  document.body.innerHTML = html;
  const ctx: MeasureContext = {
    viewportHeight: window.innerHeight,
    docHeight: document.documentElement.scrollHeight,
  };
  return discoverSlices(document).map((slice) => ({ slice, ...measureSlice(slice, ctx) }));
}

const box = (el: Element | null) => el!.getBoundingClientRect();
const covers = (
  outer: { left: number; top: number; width: number; height: number },
  inner: DOMRect,
) =>
  outer.left <= inner.left + 0.5 &&
  outer.top <= inner.top + 0.5 &&
  outer.left + outer.width >= inner.right - 0.5 &&
  outer.top + outer.height >= inner.bottom - 0.5;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('[spec 9.7] markers in different parents', () => {
  it('(a) a two-root fragment: the box covers both roots and is reported via markers', () => {
    const [s] = mount(twoRootFragment);
    expect(s?.slice).toMatchObject({
      sliceId: 'split_feature$aaaa',
      via: 'markers',
      sliceType: 'split_feature',
      variation: 'default',
    });
    expect(s?.status).toBe('visible');
    expect(covers(s!.rect!, box(document.querySelector('section')))).toBe(true);
    expect(covers(s!.rect!, box(document.querySelector('aside')))).toBe(true);
  });

  it('(b) start marker in one parent, end marker in its sibling: the box spans the content between them', () => {
    const [s] = mount(markersInSiblingParents);
    expect(s?.status).toBe('visible');
    expect(covers(s!.rect!, box(document.getElementById('p1')))).toBe(true);
    expect(covers(s!.rect!, box(document.getElementById('p2')))).toBe(true);
  });

  it('(c) markers moved around table rows still give a box over the rows', () => {
    const [s] = mount(tableMovedMarkers);
    expect(s?.status).toBe('visible');
    expect(covers(s!.rect!, box(document.getElementById('c1')))).toBe(true);
    expect(covers(s!.rect!, box(document.getElementById('c2')))).toBe(true);
  });

  it('(d) markers enclosing a page-sized gap are unlocatable: no box rather than a wrong one', () => {
    const [s] = mount(pageSizedGap);
    expect(s?.status).toBe('unlocatable');
    expect(s?.rect).toBeNull();
  });
});

describe('[spec 9.1] detection order', () => {
  it('(e) the attribute root wins over markers for the same id, and the type comes from the attribute', () => {
    const [s] = mount(attributeBeatsMarkers);
    expect(s?.slice).toMatchObject({ via: 'attribute', sliceType: 'mixed_cards' });
    const section = box(document.querySelector('section'));
    expect(s!.rect).toMatchObject({ top: section.top, height: section.height });
  });

  it('lists slices in document order with a type derived from the id when no attribute says it', () => {
    mount(twoRootFragment + attributeBeatsMarkers);
    const ids = discoverSlices(document).map((s) => [s.index, s.sliceId]);
    expect(ids).toEqual([
      [0, 'split_feature$aaaa'],
      [1, 'mixed_cards$eeee'],
    ]);
    document.body.innerHTML =
      '<!--prismic-slice-start:hero$x--><p>h</p><!--prismic-slice-end:hero$x-->';
    expect(discoverSlices(document)[0]).toMatchObject({ sliceType: 'hero', variation: undefined });
  });

  it('counts the same instance id rendered twice as a duplicate', () => {
    document.body.innerHTML = twoRootFragment + twoRootFragment;
    expect(discoverSlices(document)[0]?.duplicates).toBe(2);
  });
});

describe('[spec 9.2] hidden versus unlocatable', () => {
  it('a slice with no box at this width is hidden on both detection paths', () => {
    const result = mount(hiddenSlice);
    expect(result.map((r) => [r.slice.via, r.status])).toEqual([
      ['attribute', 'hidden'],
      ['markers', 'hidden'],
    ]);
  });
});
