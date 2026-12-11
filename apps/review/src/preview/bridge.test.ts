import type { FromParent } from '@live-review/protocol';
import { createBridge, type BridgeState } from './bridge';

const SITE = 'http://localhost:3000';
const frameWindow = { tag: 'frame' };
const ready = { type: 'lr:ready', protocol: 1, build: 'abc', href: `${SITE}/` };

function setup(overrides: Partial<Parameters<typeof createBridge>[0]> = {}) {
  vi.useFakeTimers();
  const states: BridgeState[] = [];
  const posted: { msg: FromParent; origin: string }[] = [];
  const received: unknown[] = [];
  const invalid: string[] = [];
  const bridge = createBridge({
    siteOrigin: SITE,
    ack: () => ({ mode: 'browse', uiScale: 1, debug: false }),
    isFrameWindow: (s) => s === frameWindow,
    post: (msg, origin) => posted.push({ msg, origin }),
    onState: (s) => states.push(s),
    onMessage: (m) => received.push(m),
    onInvalid: (t, i) => invalid.push(`${t}: ${i}`),
    ...overrides,
  });
  const from = (data: unknown, origin = SITE, source: unknown = frameWindow) =>
    bridge.receive({ origin, source, data });
  return { bridge, states, posted, received, invalid, from };
}

afterEach(() => vi.useRealTimers());

describe('[spec 8.2] handshake', () => {
  it('answers a supported ready with an ack to the site origin and becomes connected', () => {
    const t = setup();
    t.bridge.start();
    t.bridge.frameLoaded();
    t.from(ready);
    expect(t.posted).toEqual([
      { msg: { type: 'lr:ack', protocol: 1, mode: 'browse', uiScale: 1 }, origin: SITE },
    ]);
    expect(t.bridge.state).toEqual({
      kind: 'connected',
      build: 'abc',
      href: `${SITE}/`,
      reconnects: 0,
    });
  });

  it('carries the debug flag in the ack when the HUD is on', () => {
    const t = setup({ ack: () => ({ mode: 'comment', uiScale: 1.5, debug: true }) });
    t.bridge.start();
    t.from(ready);
    expect(t.posted[0]?.msg).toEqual({
      type: 'lr:ack',
      protocol: 1,
      mode: 'comment',
      uiScale: 1.5,
      debug: true,
    });
  });

  it('a second ready after an iframe reload is acked again and counted as a reconnect', () => {
    const t = setup();
    t.bridge.start();
    t.from(ready);
    t.bridge.frameLoaded();
    expect(t.posted.map((p) => p.msg.type)).toEqual(['lr:ack', 'lr:ping']);
    expect(t.bridge.state.kind).toBe('connected');
    t.from(ready);
    expect(t.posted.map((p) => p.msg.type)).toEqual(['lr:ack', 'lr:ping', 'lr:ack']);
    expect(t.bridge.state).toMatchObject({ kind: 'connected', reconnects: 1 });
  });

  it('a load after ready (slow images) keeps the connection when the overlay answers the ping', () => {
    const t = setup();
    t.bridge.start();
    t.from(ready);
    t.bridge.frameLoaded();
    t.from({ type: 'lr:pong' });
    vi.advanceTimersByTime(10000);
    expect(t.bridge.state.kind).toBe('connected');
    expect(t.received).toEqual([]); // pong is not forwarded
  });

  it('a load with neither pong nor ready within 6 s means the new document is blocked', () => {
    const t = setup();
    t.bridge.start();
    t.from(ready);
    t.bridge.frameLoaded();
    vi.advanceTimersByTime(6000);
    expect(t.bridge.state.kind).toBe('blocked');
  });

  it('ignores every other message before the handshake, then forwards them', () => {
    const t = setup();
    t.bridge.start();
    const pointer = { type: 'lr:pointer', anchor: null };
    t.from(pointer);
    expect(t.received).toEqual([]);
    t.from(ready);
    t.from(pointer);
    expect(t.received).toEqual([pointer]);
  });

  it('drops outgoing messages while not connected (full-state messages are re-sent after the ack)', () => {
    const t = setup();
    t.bridge.start();
    t.bridge.send({ type: 'lr:set-mode', mode: 'comment' });
    expect(t.posted).toEqual([]);
    t.from(ready);
    t.bridge.send({ type: 'lr:set-mode', mode: 'comment' });
    expect(t.posted.map((p) => p.msg.type)).toEqual(['lr:ack', 'lr:set-mode']);
  });
});

describe('[spec 12.1] states', () => {
  it('becomes blocked when no ready arrives within 6 s of load', () => {
    const t = setup();
    t.bridge.start();
    vi.advanceTimersByTime(5000);
    t.bridge.frameLoaded(); // the load re-arms the 6 s
    vi.advanceTimersByTime(5999);
    expect(t.bridge.state.kind).toBe('loading');
    vi.advanceTimersByTime(1);
    expect(t.bridge.state.kind).toBe('blocked');
  });

  it('becomes blocked when load never fires', () => {
    const t = setup();
    t.bridge.start();
    vi.advanceTimersByTime(6000);
    expect(t.bridge.state.kind).toBe('blocked');
  });

  it('a ready with an unsupported protocol gets no ack and the unsupported state', () => {
    const t = setup();
    t.bridge.start();
    t.from({ ...ready, protocol: 2 });
    expect(t.posted).toEqual([]);
    expect(t.bridge.state).toEqual({ kind: 'unsupported', protocol: 2 });
    vi.advanceTimersByTime(10000);
    expect(t.bridge.state.kind).toBe('unsupported'); // the timer no longer turns it into blocked
  });
});

describe('[spec 8.1] origin and source checks', () => {
  it('ignores a ready from another origin, and from another window on the right origin', () => {
    const t = setup();
    t.bridge.start();
    t.from(ready, 'http://evil.localhost:4000');
    t.from(ready, SITE, { tag: 'other' });
    expect(t.posted).toEqual([]);
    expect(t.bridge.state.kind).toBe('loading');
  });

  it('counts an invalid known message and never answers it', () => {
    const t = setup();
    t.bridge.start();
    t.from(ready);
    t.from({ type: 'lr:pointer', anchor: { kind: 'page', xRatio: 5, yRatio: 0 } });
    t.from({ type: 'lr:something-new' });
    expect(t.received).toEqual([]);
    expect(t.invalid).toEqual(['lr:pointer: anchor.xRatio: Invalid input']);
    expect(t.posted).toHaveLength(1);
  });
});
