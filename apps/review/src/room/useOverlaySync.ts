import type { Anchor, FromParent, Mode, Peer, Pin } from '@live-review/protocol';
import { useEffect } from 'react';

export interface OverlayState {
  mode: Mode;
  uiScale: number;
  peers: Peer[];
  pins: Pin[];
  draft: { anchor: Anchor } | null;
  /** The local user's colour: draft pin and selection outline. */
  color: string;
  selection: string | null;
  order: readonly string[] | null;
  /** Not sent: a dependency, so the order is re-sent for each page and a reorder never leaks into another (navigation.spec.ts). */
  pageKey: string;
}

/**
 * The parent → overlay half of the seam (SPEC §8.2): one `set-*` message per piece of state.
 * Each carries the full value, so re-sending after a (re)connect is idempotent; `reconnects` is a
 * dependency so a new connection gets everything again.
 */
export function useOverlaySync(
  link: { connected: boolean; reconnects: number; send(msg: FromParent): void },
  s: OverlayState,
): void {
  const { connected, reconnects, send } = link;
  useEffect(
    () => void (connected && send({ type: 'lr:set-peers', peers: s.peers })),
    [connected, reconnects, s.peers, send],
  );
  useEffect(
    () => void (connected && send({ type: 'lr:set-mode', mode: s.mode })),
    [connected, reconnects, s.mode, send],
  );
  useEffect(
    () => void (connected && send({ type: 'lr:set-ui-scale', uiScale: s.uiScale })),
    [connected, reconnects, s.uiScale, send],
  );
  useEffect(
    () => void (connected && send({ type: 'lr:set-pins', pins: s.pins })),
    [connected, reconnects, s.pins, send],
  );
  useEffect(
    () =>
      void (
        connected &&
        send({
          type: 'lr:set-draft-pin',
          draft: s.draft ? { anchor: s.draft.anchor, color: s.color } : null,
        })
      ),
    [connected, reconnects, s.draft, s.color, send],
  );
  useEffect(
    () =>
      void (connected && send({ type: 'lr:set-selection', sliceId: s.selection, color: s.color })),
    [connected, reconnects, s.selection, s.color, send],
  );
  useEffect(
    () =>
      void (
        connected && send({ type: 'lr:demo-set-order', sliceIds: s.order ? [...s.order] : null })
      ),
    [connected, reconnects, s.order, s.pageKey, send],
  );
}
