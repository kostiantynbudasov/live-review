import { currentOrder, moveDown, moveUp, rememberPublished, remove } from './simulated-order';

const published = ['nav', 'hero', 'mixed', 'grid'];

describe('[spec 7.6] simulated order', () => {
  it('moves a slice up and down within the published list, clamped at the ends', () => {
    expect(moveUp(published, null, 'mixed')).toEqual(['nav', 'mixed', 'hero', 'grid']);
    expect(moveDown(published, ['nav', 'mixed', 'hero', 'grid'], 'mixed')).toEqual([
      'nav',
      'hero',
      'mixed',
      'grid',
    ]);
    expect(moveUp(published, null, 'nav')).toEqual(published);
    expect(moveDown(published, null, 'grid')).toEqual(published);
  });
  it('removes a slice and keeps the rest in order; reset is null', () => {
    expect(remove(published, null, 'mixed')).toEqual(['nav', 'hero', 'grid']);
    expect(currentOrder(published, null)).toEqual(published);
  });
  it('drops ids that are no longer published', () => {
    expect(currentOrder(published, ['gone', 'hero'])).toEqual(['hero']);
  });
});

const at = (href: string, ids: string[]) => ({
  href,
  slices: ids.map((sliceId, index) => ({ sliceId, index })),
});

describe('[spec 7.6] the published order is the one rendered without ?order', () => {
  it('remembers a rendering without the order parameter, per page, in DOM order', () => {
    const seen = rememberPublished(
      {},
      {
        href: 'http://localhost:3000/',
        slices: [
          { sliceId: 'hero', index: 1 },
          { sliceId: 'nav', index: 0 },
        ],
      },
    );
    expect(seen).toEqual({ '/': ['nav', 'hero'] });
    expect(rememberPublished(seen, at('http://localhost:3000/about?x=1', ['a']))).toEqual({
      '/': ['nav', 'hero'],
      '/about': ['a'],
    });
  });
  it('ignores a rendering in a simulated order, including one where a slice was removed', () => {
    const seen = rememberPublished({}, at('http://localhost:3000/', published));
    expect(
      rememberPublished(
        seen,
        at('http://localhost:3000/?order=nav,mixed,hero,grid', ['nav', 'mixed', 'hero', 'grid']),
      ),
    ).toBe(seen);
    expect(
      rememberPublished(
        seen,
        at('http://localhost:3000/?order=nav,hero,grid', ['nav', 'hero', 'grid']),
      ),
    ).toBe(seen);
  });
  it('ignores an empty list, a frame measured before any slice was found', () => {
    const seen = rememberPublished({}, at('http://localhost:3000/', published));
    expect(rememberPublished(seen, at('http://localhost:3000/', []))).toBe(seen);
  });
});
