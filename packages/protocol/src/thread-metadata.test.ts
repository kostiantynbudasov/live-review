import { describe, expect, it } from 'vitest';
import { fromThreadMetadata, toThreadMetadata, type ThreadAnchorInfo } from './thread-metadata';

describe('[spec 11.3] thread metadata round-trip', () => {
  const sliceInfo: ThreadAnchorInfo = {
    pageKey: '/',
    anchor: { kind: 'slice', sliceId: 'mixed_cards$1', xRatio: 0.3, yRatio: 0.7 },
    sliceType: 'mixed_cards',
    viewportWidth: 1440,
  };
  const stored = {
    pageKey: '/',
    anchorKind: 'slice',
    sliceId: 'mixed_cards$1',
    sliceType: 'mixed_cards',
    xRatio: 0.3,
    yRatio: 0.7,
    viewportWidth: 1440,
  };

  it('flattens a slice anchor to strings and numbers only, and rebuilds it', () => {
    const meta = toThreadMetadata(sliceInfo);
    for (const v of Object.values(meta)) expect(['string', 'number']).toContain(typeof v);
    expect(meta).toMatchObject({
      anchorKind: 'slice',
      sliceId: 'mixed_cards$1',
      sliceType: 'mixed_cards',
    });
    expect(fromThreadMetadata(meta)).toEqual(sliceInfo);
  });

  it('round-trips a page anchor with an empty sliceId and sliceType', () => {
    const info: ThreadAnchorInfo = {
      ...sliceInfo,
      anchor: { kind: 'page', xRatio: 0.5, yRatio: 0.9 },
      sliceType: '',
    };
    const meta = toThreadMetadata(info);
    expect(meta.sliceId).toBe('');
    expect(fromThreadMetadata(meta)).toEqual(info);
  });

  it('[spec 10.2] stores no page ratios, even when the caller still hands over the old snapshot', () => {
    const legacyInput = { ...sliceInfo, snapshot: { pageXRatio: 0.3, pageYRatio: 0.12 } };
    expect(toThreadMetadata(legacyInput)).toEqual(stored);
  });

  it('[spec 10.2] parses metadata without page ratios, and old metadata that still has them', () => {
    expect(fromThreadMetadata(stored)).toEqual(sliceInfo);
    expect(fromThreadMetadata({ ...stored, pageXRatio: 0.3, pageYRatio: 0.12 })).toEqual(sliceInfo);
  });

  it('returns null for metadata another app wrote', () => {
    expect(fromThreadMetadata({ foo: 'bar' })).toBeNull();
    expect(fromThreadMetadata(undefined)).toBeNull();
    expect(
      fromThreadMetadata({ ...toThreadMetadata(sliceInfo), anchorKind: 'slice', sliceId: '' }),
    ).toBeNull();
  });
});
