/**
 * The review app's end of the seam (SPEC §8.1, §8.2, §12.1): accepts messages only from the
 * iframe's window on the site origin, parses them through the protocol package, answers a
 * supported `lr:ready` with `lr:ack`, and turns silence into the Blocked state.
 */
import {
  PROTOCOL,
  parseFromOverlay,
  type FromOverlay,
  type FromParent,
  type Mode,
} from '@live-review/protocol';

export type BridgeState =
  | { kind: 'loading' }
  | { kind: 'connected'; build: string; href: string; reconnects: number }
  | { kind: 'blocked' }
  | { kind: 'unsupported'; protocol: number };

export interface BridgeOptions {
  siteOrigin: string;
  supported?: readonly number[];
  timeoutMs?: number;
  /** What the ack should carry at the moment it is sent. */
  ack: () => { mode: Mode; uiScale: number; debug: boolean };
  /** `event.source === iframe.contentWindow` */
  isFrameWindow(source: unknown): boolean;
  /** `iframe.contentWindow.postMessage(msg, origin)`; never called with "*". */
  post(msg: FromParent, targetOrigin: string): void;
  onState(state: BridgeState): void;
  onMessage(msg: Exclude<FromOverlay, { type: 'lr:ready' | 'lr:pong' }>): void;
  onInvalid?(type: string, issue: string): void;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

export interface Bridge {
  readonly state: BridgeState;
  /** Call once the iframe element is mounted: starts the "load never fires" timer. */
  start(): void;
  /** The iframe's `load` event: the overlay now has 6 s to say `lr:ready`. */
  frameLoaded(): void;
  /** A `message` event on the review window. */
  receive(event: { origin: string; source: unknown; data: unknown }): void;
  /** Sends to the overlay; dropped while not connected (every `set-*` is full state, so nothing is lost). */
  send(msg: FromParent): void;
  destroy(): void;
}

export function createBridge(opts: BridgeOptions): Bridge {
  const supported = opts.supported ?? [PROTOCOL];
  const timeoutMs = opts.timeoutMs ?? 6000;
  const setT = opts.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearT = opts.clearTimeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let state: BridgeState = { kind: 'loading' };
  let timer: unknown = null;
  let reconnects = -1;

  function setState(next: BridgeState) {
    state = next;
    opts.onState(next);
  }
  function arm() {
    disarm();
    timer = setT(() => {
      timer = null;
      setState({ kind: 'blocked' });
    }, timeoutMs);
  }
  function disarm() {
    if (timer !== null) clearT(timer);
    timer = null;
  }

  return {
    get state() {
      return state;
    },
    start() {
      setState({ kind: 'loading' });
      arm();
    },
    frameLoaded() {
      // `load` fires after the whole document loaded, which may be after `ready` (first load) or
      // for a new document (navigation). Ask: a live acked overlay answers with `lr:pong`; a new
      // document answers with a fresh `ready`; silence for 6 s means blocked.
      if (state.kind === 'connected') opts.post({ type: 'lr:ping' }, opts.siteOrigin);
      arm();
    },
    receive(event) {
      if (event.origin !== opts.siteOrigin || !opts.isFrameWindow(event.source)) return;
      const msg = parseFromOverlay(event.data, opts.onInvalid);
      if (!msg) return;
      if (msg.type === 'lr:ready') {
        if (!supported.includes(msg.protocol)) {
          disarm();
          setState({ kind: 'unsupported', protocol: msg.protocol }); // no ack: read-only preview
          return;
        }
        const { mode, uiScale, debug } = opts.ack();
        const ack: FromParent = { type: 'lr:ack', protocol: PROTOCOL, mode, uiScale };
        if (debug) ack.debug = true;
        opts.post(ack, opts.siteOrigin);
        disarm();
        reconnects++;
        setState({ kind: 'connected', build: msg.build, href: msg.href, reconnects });
        return;
      }
      if (state.kind !== 'connected') return; // nothing before the handshake
      if (msg.type === 'lr:pong') {
        disarm(); // same document, overlay alive
        return;
      }
      opts.onMessage(msg);
    },
    send(msg) {
      if (state.kind !== 'connected') return;
      opts.post(msg, opts.siteOrigin);
    },
    destroy() {
      disarm();
    },
  };
}
