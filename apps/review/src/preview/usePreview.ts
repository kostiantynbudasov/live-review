import type { FromOverlay, FromParent, Mode } from '@live-review/protocol';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { HANDSHAKE_TIMEOUT_MS, SITE_ORIGIN, SUPPORTED_PROTOCOLS } from '../config';
import { createBridge, type Bridge, type BridgeState } from './bridge';

export interface PreviewOptions {
  mode: Mode;
  uiScale: number;
  debug: boolean;
  onMessage(msg: Exclude<FromOverlay, { type: 'lr:ready' | 'lr:pong' }>): void;
  onInvalid(type: string, issue: string): void;
}

/** Wires the bridge state machine to an iframe element and the window's `message` events. */
export function usePreview(iframe: RefObject<HTMLIFrameElement | null>, opts: PreviewOptions) {
  const [state, setState] = useState<BridgeState>({ kind: 'loading' });
  const latest = useRef(opts);
  useEffect(() => {
    latest.current = opts;
  });
  const bridgeRef = useRef<Bridge | null>(null);

  useEffect(() => {
    const bridge = createBridge({
      siteOrigin: SITE_ORIGIN,
      supported: SUPPORTED_PROTOCOLS,
      timeoutMs: HANDSHAKE_TIMEOUT_MS,
      ack: () => ({
        mode: latest.current.mode,
        uiScale: latest.current.uiScale,
        debug: latest.current.debug,
      }),
      isFrameWindow: (source) => source !== null && source === iframe.current?.contentWindow,
      post: (msg, origin) => iframe.current?.contentWindow?.postMessage(msg, origin),
      onState: setState,
      onMessage: (m) => latest.current.onMessage(m),
      onInvalid: (t, i) => latest.current.onInvalid(t, i),
    });
    bridgeRef.current = bridge;
    const onMessage = (e: MessageEvent) => bridge.receive(e);
    window.addEventListener('message', onMessage);
    bridge.start();
    return () => {
      window.removeEventListener('message', onMessage);
      bridge.destroy();
      bridgeRef.current = null;
    };
  }, [iframe]);

  return useMemo(
    () => ({
      state,
      frameLoaded: () => bridgeRef.current?.frameLoaded(),
      send: (msg: FromParent) => bridgeRef.current?.send(msg),
    }),
    [state],
  );
}
