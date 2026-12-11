/**
 * The overlay's end of the seam (SPEC §8.1, §8.2). It trusts exactly one origin, the one that
 * served the script, checks `event.source`, parses through the protocol package and processes
 * nothing before `lr:ack`.
 */
import {
  parseFromParent,
  type FromOverlay,
  type FromParent,
  type OnInvalid,
} from '@live-review/protocol';

export interface ConnectionOptions {
  win: Window;
  trustedOrigin: string;
  /** The window allowed to talk to us; `window.parent` in production. */
  parent: Window;
  onMessage(msg: FromParent): void;
  onInvalid: OnInvalid;
}

export interface Connection {
  post(msg: FromOverlay): void;
  readonly acked: boolean;
  destroy(): void;
}

export function createConnection(opts: ConnectionOptions): Connection {
  const { win, trustedOrigin, parent } = opts;
  let acked = false;

  const onMessage = (event: MessageEvent) => {
    if (event.origin !== trustedOrigin || event.source !== parent) return;
    const msg = parseFromParent(event.data, opts.onInvalid);
    if (!msg) return;
    if (msg.type === 'lr:ack') {
      if (acked) return; // a second ack is ignored
      acked = true;
    } else if (!acked) {
      return; // nothing is processed before the handshake completes
    }
    opts.onMessage(msg);
  };
  win.addEventListener('message', onMessage);

  return {
    post(msg) {
      parent.postMessage(msg, trustedOrigin); // never "*", not even for lr:ready
    },
    get acked() {
      return acked;
    },
    destroy() {
      win.removeEventListener('message', onMessage);
    },
  };
}
