/**
 * Wires the connection, the tracker, the renderer and the input together (SPEC §4.3, §8).
 * The overlay is a renderer of the parent's state: it keeps no data of its own.
 */
import {
  PROTOCOL,
  scrollTargetFor,
  type FromParent,
  type Point,
  type Anchor,
  resolveAnchor,
} from '@live-review/protocol';
import { createConnection } from './connect';
import { createRenderer } from './draw';
import { attachInput } from './input';
import { createTracker } from './tracker';
import {
  anchorAt,
  buildView,
  DEFAULT_PARENT_STATE,
  interestingSlices,
  measuredMap,
  sliceUnder,
  type ParentState,
} from './view';

export interface OverlayOptions {
  win: Window;
  trustedOrigin: string;
  build: string;
  /** The window allowed to talk to us. Defaults to `win.parent`. */
  parent?: Window;
}

export interface OverlayHandle {
  destroy(): void;
  readonly invalidCount: number;
}

export function startOverlay(opts: OverlayOptions): OverlayHandle {
  const { win, trustedOrigin } = opts;
  const parent = opts.parent ?? win.parent;

  const state: ParentState = { ...DEFAULT_PARENT_STATE };
  let pointer: Point | null = null;
  let lastPointerAnchor = 'null';
  let debug = false;
  let invalidCount = 0;
  const warned = new Set<string>();

  const renderer = createRenderer(win, {
    onChipClick: (sliceId) => conn.post({ type: 'lr:select-slice', sliceId }),
    onPinClick: (threadId) => conn.post({ type: 'lr:pin-clicked', threadId }),
    onCaptureClick: (point) => {
      if (state.mode !== 'comment') return;
      tracker.measureNow(); // the click may follow a scroll the next frame has not measured yet
      const snap = tracker.snapshot;
      if (!snap) return;
      const anchor = anchorAt(point, snap);
      const slice = sliceUnder(point, snap);
      const msg: Extract<Parameters<typeof conn.post>[0], { type: 'lr:place-pin' }> = {
        type: 'lr:place-pin',
        anchor,
        viewportWidth: snap.viewport.width,
      };
      if (slice) msg.sliceType = slice.sliceType;
      conn.post(msg);
    },
  });

  const tracker = createTracker({
    win,
    onSlices: (slices, settled, href) => conn.post({ type: 'lr:slices', href, settled, slices }),
    onLocation: (href, title) => conn.post({ type: 'lr:location', href, title }),
    onFrame: (snapshot) => {
      // The pointer's anchor travels at most once per frame, and only when it changed.
      const anchor = pointer ? anchorAt(pointer, snapshot) : null;
      const key = JSON.stringify(anchor);
      if (key !== lastPointerAnchor) {
        lastPointerAnchor = key;
        conn.post({ type: 'lr:pointer', anchor });
      }
      renderer.render(buildView(state, snapshot, pointer));
      tracker.setInterest(interestingSlices(state, pointer, snapshot));
    },
    onStats: (msPerFrame, frames) => {
      if (debug) conn.post({ type: 'lr:debug-stats', msPerFrame, frames, invalid: invalidCount });
    },
  });

  function scrollTo(target: Extract<FromParent, { type: 'lr:scroll-to' }>['target']) {
    const snap = tracker.snapshot;
    if (!snap) return;
    const anchor: Anchor | null =
      target.kind === 'thread'
        ? (state.pins.find((p) => p.threadId === target.threadId)?.anchor ?? null)
        : { kind: 'slice', sliceId: target.sliceId, xRatio: 0.5, yRatio: 0 };
    if (!anchor) return;
    const r = resolveAnchor(anchor, measuredMap(snap), snap.settled, snap.page);
    const top = scrollTargetFor(r, snap.viewport.height, snap.topInset, snap.page.scrollY);
    if (top !== null) win.scrollTo({ top, behavior: 'smooth' });
  }

  function onMessage(msg: FromParent) {
    switch (msg.type) {
      case 'lr:ack':
        state.mode = msg.mode;
        renderer.setMode(msg.mode);
        state.uiScale = msg.uiScale;
        debug = msg.debug === true;
        win.dispatchEvent(new CustomEvent('live-review:connected'));
        tracker.start();
        break;
      case 'lr:set-mode':
        state.mode = msg.mode;
        renderer.setMode(msg.mode);
        break;
      case 'lr:set-ui-scale':
        state.uiScale = msg.uiScale;
        break;
      case 'lr:set-pins':
        state.pins = msg.pins;
        break;
      case 'lr:set-draft-pin':
        state.draft = msg.draft;
        break;
      case 'lr:set-peers':
        state.peers = msg.peers;
        break;
      case 'lr:set-selection':
        state.selection = msg.sliceId ? { sliceId: msg.sliceId, color: msg.color } : null;
        state.localColor = msg.color;
        break;
      case 'lr:scroll-to':
        scrollTo(msg.target);
        break;
      case 'lr:ping':
        conn.post({ type: 'lr:pong' });
        break;
      case 'lr:demo-set-order':
        // The site listens for this same-document event; the overlay stays the only validated entry (SPEC §7.6).
        win.dispatchEvent(
          new CustomEvent('live-review:demo-order', { detail: { sliceIds: msg.sliceIds } }),
        );
        break;
    }
    tracker.requestFrame();
  }

  const conn = createConnection({
    win,
    trustedOrigin,
    parent,
    onMessage,
    onInvalid: (type, issue) => {
      invalidCount++;
      if (debug)
        conn.post({ type: 'lr:debug-stats', msPerFrame: 0, frames: 0, invalid: invalidCount });
      if (!warned.has(type) && !trustedOrigin.startsWith('https:')) {
        warned.add(type);
        console.warn(`[live-review] dropped invalid ${type}: ${issue}`);
      }
    },
  });

  const detachInput = attachInput(win, {
    onPointer: (p) => {
      pointer = p;
      tracker.requestFrame();
    },
    onShortcut: (key) => conn.post({ type: 'lr:shortcut', key }),
  });

  conn.post({ type: 'lr:ready', protocol: PROTOCOL, build: opts.build, href: win.location.href });

  return {
    destroy() {
      detachInput();
      tracker.stop();
      renderer.destroy();
      conn.destroy();
    },
    get invalidCount() {
      return invalidCount;
    },
  };
}
