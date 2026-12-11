import type { FromParent } from '@live-review/protocol';
import { createConnection } from './connect';

// A real window stands for the review app: `event.source` must be a Window, and postMessage
// with a mismatched target origin is dropped by the browser itself.
const TRUSTED = location.origin;
const ack = { type: 'lr:ack', protocol: 1, mode: 'browse', uiScale: 1 };
const setMode = { type: 'lr:set-mode', mode: 'comment' };

function setup() {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const parent = iframe.contentWindow!;
  const received: FromParent[] = [];
  const invalid: string[] = [];
  const posted: { data: unknown; origin: string }[] = [];
  parent.addEventListener('message', (e) => posted.push({ data: e.data, origin: e.origin }));
  const conn = createConnection({
    win: window,
    trustedOrigin: TRUSTED,
    parent,
    onMessage: (m) => received.push(m),
    onInvalid: (t, issue) => invalid.push(`${t}: ${issue}`),
  });
  const deliver = (data: unknown, origin = TRUSTED, source: Window = parent) =>
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  const flush = () => new Promise((r) => setTimeout(r, 20));
  return {
    conn,
    received,
    invalid,
    posted,
    deliver,
    flush,
    destroy() {
      conn.destroy();
      iframe.remove();
    },
  };
}

describe('[spec 8.1] origin and source checks', () => {
  it('ignores a valid message from another origin', () => {
    const t = setup();
    t.deliver(ack, 'http://evil.localhost:4000');
    t.deliver(setMode, 'http://evil.localhost:4000');
    expect(t.received).toEqual([]);
    t.destroy();
  });

  it('ignores a valid message from the right origin but another window', () => {
    const t = setup();
    t.deliver(ack, TRUSTED, window);
    expect(t.received).toEqual([]);
    t.destroy();
  });

  it('drops an invalid known message, counts it, and never replies', async () => {
    const t = setup();
    t.deliver(ack);
    t.deliver({
      type: 'lr:set-pins',
      pins: [
        {
          threadId: 't',
          anchor: { kind: 'page', xRatio: 5, yRatio: 0 },
          label: '',
          color: '#000000',
          resolved: false,
          selected: false,
        },
      ],
    });
    await t.flush();
    expect(t.received.map((m) => m.type)).toEqual(['lr:ack']);
    expect(t.invalid).toEqual(['lr:set-pins: pins.0.anchor.xRatio: Invalid input']);
    expect(t.posted).toEqual([]);
    t.destroy();
  });

  it('posts to the trusted origin, which the browser delivers to the parent window', async () => {
    const t = setup();
    const ready = {
      type: 'lr:ready',
      protocol: 1,
      build: 'test',
      href: 'http://localhost:3000/',
    } as const;
    t.conn.post(ready);
    await t.flush();
    expect(t.posted).toEqual([{ data: ready, origin: TRUSTED }]);
    t.destroy();
  });
});

describe('[spec 8.2] handshake', () => {
  it('processes nothing before the ack, then everything, and ignores a second ack', () => {
    const t = setup();
    t.deliver(setMode);
    expect(t.received).toEqual([]);
    expect(t.conn.acked).toBe(false);
    t.deliver(ack);
    t.deliver(ack);
    t.deliver(setMode);
    expect(t.received.map((m) => m.type)).toEqual(['lr:ack', 'lr:set-mode']);
    t.destroy();
  });
});
