import { describe, expect, it } from 'vitest';
import { applyOrder, parseOrder } from './order';

const slices = [{ id: 'nav$1' }, { id: 'hero$2' }, { id: 'mixed$3' }, { id: 'grid$4' }];

describe('[spec 7.6] server-side simulated order (ADR-003)', () => {
  it('renders the published order without a param', () => {
    expect(applyOrder(slices, undefined)).toEqual(slices);
    expect(applyOrder(slices, '')).toEqual(slices);
  });
  it('reorders and drops slices as the param says, ignoring unknown ids and duplicates', () => {
    expect(applyOrder(slices, 'nav$1,mixed$3,hero$2,grid$4').map((s) => s.id)).toEqual([
      'nav$1',
      'mixed$3',
      'hero$2',
      'grid$4',
    ]);
    expect(applyOrder(slices, 'nav$1,hero$2,grid$4').map((s) => s.id)).toEqual([
      'nav$1',
      'hero$2',
      'grid$4',
    ]);
    expect(applyOrder(slices, 'evil$9,nav$1,nav$1').map((s) => s.id)).toEqual(['nav$1']);
  });
  it('caps the list at 200 ids', () => {
    expect(parseOrder(Array.from({ length: 300 }, (_, i) => `s$${i}`).join(','))).toHaveLength(200);
  });
});
