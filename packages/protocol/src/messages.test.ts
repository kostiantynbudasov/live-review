import { describe, expect, it } from 'vitest';
import {
  ackSchema,
  anchorSchema,
  parseFromOverlay,
  parseFromParent,
  PROTOCOL,
  readySchema,
  setPeersSchema,
  setPinsSchema,
  slicesSchema,
} from './messages';

const sliceAnchor = { kind: 'slice', sliceId: 'hero$f1d2', xRatio: 0.25, yRatio: 0.5 } as const;
const pin = {
  threadId: 't1',
  anchor: sliceAnchor,
  label: 'Thread 1 by Anna',
  color: '#ff0066',
  resolved: false,
  selected: false,
};
const peer = {
  connectionId: 3,
  name: 'Boris',
  color: '#00aaff',
  cursor: sliceAnchor,
  selectedSliceId: null,
};
const sliceInfo = {
  sliceId: 'hero$f1d2',
  sliceType: 'hero',
  variation: 'default',
  index: 0,
  status: 'visible',
  positioning: 'flow',
  via: 'attribute',
} as const;

const fixtures = {
  parent: [
    { type: 'lr:ack', protocol: PROTOCOL, mode: 'browse', uiScale: 1 },
    { type: 'lr:set-mode', mode: 'comment' },
    { type: 'lr:set-ui-scale', uiScale: 1.5 },
    { type: 'lr:set-pins', pins: [pin] },
    { type: 'lr:set-draft-pin', draft: { anchor: sliceAnchor, color: '#ff0066' } },
    { type: 'lr:set-peers', peers: [peer] },
    { type: 'lr:scroll-to', target: { kind: 'thread', threadId: 't1' } },
    { type: 'lr:demo-set-order', sliceIds: ['a', 'b'] },
    { type: 'lr:set-selection', sliceId: 'hero$f1d2', color: '#ff0066' },
    { type: 'lr:ping' },
  ],
  overlay: [
    { type: 'lr:ready', protocol: 1, build: 'dev', href: 'http://localhost:3000/' },
    { type: 'lr:slices', href: 'http://localhost:3000/', settled: true, slices: [sliceInfo] },
    { type: 'lr:location', href: 'http://localhost:3000/about', title: 'About' },
    { type: 'lr:pointer', anchor: null },
    { type: 'lr:select-slice', sliceId: null },
    { type: 'lr:place-pin', anchor: sliceAnchor, sliceType: 'hero', viewportWidth: 1440 },
    { type: 'lr:pin-clicked', threadId: 't1' },
    { type: 'lr:shortcut', key: 'Escape' },
    { type: 'lr:debug-stats', msPerFrame: 0.4, frames: 60, invalid: 0 },
    { type: 'lr:pong' },
  ],
};

describe('[spec 8.4] [spec 8.5] every message schema accepts its fixture', () => {
  it.each(fixtures.parent)('parent → overlay %j', (msg) => {
    expect(parseFromParent(msg)).toEqual(msg);
  });
  it.each(fixtures.overlay)('overlay → parent %j', (msg) => {
    expect(parseFromOverlay(msg)).toEqual(msg);
  });
});

describe('[spec 8.4] [spec 8.5] [spec 10.3] the retired pageRatios field', () => {
  const pageRatios = { xRatio: 0.5, yRatio: 0.1 };
  it('a pin that still carries pageRatios parses, and the field is dropped', () => {
    const old = { type: 'lr:set-pins', pins: [{ ...pin, pageRatios }] };
    expect(parseFromParent(old)).toEqual({ type: 'lr:set-pins', pins: [pin] });
  });
  it('a place-pin that still carries pageRatios parses, and the field is dropped', () => {
    const placed = {
      type: 'lr:place-pin',
      anchor: sliceAnchor,
      sliceType: 'hero',
      viewportWidth: 1440,
    };
    expect(parseFromOverlay({ ...placed, pageRatios })).toEqual(placed);
  });
});

describe('[spec 8.1] invalid and unknown messages', () => {
  it('rejects a message of the other direction (wrong type for this side)', () => {
    expect(parseFromParent(fixtures.overlay[0])).toBeUndefined();
    expect(parseFromOverlay(fixtures.parent[0])).toBeUndefined();
  });

  it('returns undefined for unknown types and does not report them (forward compatibility)', () => {
    const invalid: string[] = [];
    expect(
      parseFromParent({ type: 'lr:future-thing', payload: 1 }, (t) => invalid.push(t)),
    ).toBeUndefined();
    expect(parseFromOverlay({ type: 'lr:future-thing' }, (t) => invalid.push(t))).toBeUndefined();
    expect(parseFromParent('lr:ack', (t) => invalid.push(t))).toBeUndefined();
    expect(parseFromParent(null, (t) => invalid.push(t))).toBeUndefined();
    expect(invalid).toEqual([]);
  });

  it('drops a known type that fails validation and reports it once with the issue path', () => {
    const invalid: string[] = [];
    const bad = { type: 'lr:set-pins', pins: [{ ...pin, anchor: { ...sliceAnchor, xRatio: 5 } }] };
    expect(parseFromParent(bad, (t, issue) => invalid.push(`${t} ${issue}`))).toBeUndefined();
    expect(invalid).toHaveLength(1);
    expect(invalid[0]).toMatch(/^lr:set-pins pins\.0\.anchor\.xRatio/);
  });

  it('rejects an out-of-range ratio', () => {
    expect(anchorSchema.safeParse({ ...sliceAnchor, yRatio: 1.01 }).success).toBe(false);
    expect(anchorSchema.safeParse({ ...sliceAnchor, xRatio: -0.1 }).success).toBe(false);
  });

  it('rejects oversized arrays: pins > 500, peers > 20, slices > 200', () => {
    expect(
      setPinsSchema.safeParse({ type: 'lr:set-pins', pins: Array.from({ length: 501 }, () => pin) })
        .success,
    ).toBe(false);
    expect(
      setPeersSchema.safeParse({
        type: 'lr:set-peers',
        peers: Array.from({ length: 21 }, () => peer),
      }).success,
    ).toBe(false);
    expect(
      slicesSchema.safeParse({
        type: 'lr:slices',
        href: 'http://localhost:3000/',
        settled: false,
        slices: Array.from({ length: 201 }, () => sliceInfo),
      }).success,
    ).toBe(false);
  });

  it('rejects an over-long id (> 200 chars) and an empty one', () => {
    expect(anchorSchema.safeParse({ ...sliceAnchor, sliceId: 'x'.repeat(201) }).success).toBe(
      false,
    );
    expect(anchorSchema.safeParse({ ...sliceAnchor, sliceId: '' }).success).toBe(false);
  });

  it('rejects a bad colour and a non-URL href', () => {
    expect(
      setPinsSchema.safeParse({ type: 'lr:set-pins', pins: [{ ...pin, color: 'red' }] }).success,
    ).toBe(false);
    expect(
      readySchema.safeParse({ type: 'lr:ready', protocol: 1, build: 'dev', href: 'not a url' })
        .success,
    ).toBe(false);
  });
});

describe('[spec 8.2] handshake versioning', () => {
  it('ack carries exactly the supported protocol major', () => {
    expect(
      ackSchema.safeParse({ type: 'lr:ack', protocol: 2, mode: 'browse', uiScale: 1 }).success,
    ).toBe(false);
  });
  it('ready may announce a newer protocol so the review app can say it is unsupported', () => {
    expect(
      parseFromOverlay({
        type: 'lr:ready',
        protocol: 2,
        build: 'x',
        href: 'http://localhost:3000/',
      })?.type,
    ).toBe('lr:ready');
  });
});
