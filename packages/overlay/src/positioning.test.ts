import positioning from '../../../tests/fixtures/harness/positioning.html?raw';
import { classifyPositioning } from './positioning';

const el = (id: string) => document.getElementById(id)!;

beforeEach(() => {
  document.body.innerHTML = positioning;
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('[spec 9.6] positioning classification', () => {
  it('a sticky root is sticky; a plain fixed root is fixed; a positioned root is flow', () => {
    expect(classifyPositioning(el('sticky'))).toBe('sticky');
    expect(classifyPositioning(el('fixed'))).toBe('fixed');
    expect(classifyPositioning(el('flow'))).toBe('flow');
  });

  it('fixed under a transform, filter or contain: paint ancestor is classified as flow', () => {
    expect(classifyPositioning(el('fixed-under-transform'))).toBe('flow');
    expect(classifyPositioning(el('fixed-under-filter'))).toBe('flow');
    expect(classifyPositioning(el('fixed-under-contain'))).toBe('flow');
  });

  it('a descendant of a sticky ancestor is sticky', () => {
    expect(classifyPositioning(el('child-of-sticky'))).toBe('sticky');
  });
});
