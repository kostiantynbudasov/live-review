import { isEditable } from '@live-review/overlay/input';
import type { FromOverlay, Mode, SliceInfo, ThreadAnchorInfo } from '@live-review/protocol';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { USERS, type UserId } from '../config';
import { Hud, type Stats } from '../hud/Hud';
import { deviceWidth, uiScaleFor, type DeviceId } from '../preview/devices';
import { PreviewPane } from '../preview/PreviewPane';
import { usePreview } from '../preview/usePreview';
import type { Collab } from './collab';
import { Composer } from './Composer';
import { ConnectionBar } from './ConnectionBar';
import { fakePeers } from './fake-peers';
import { describeCursor, useLocalPresence } from './local-presence';
import { peersFor } from './presence';
import { Sidebar } from './Sidebar';
import {
  isSimulated,
  moveDown,
  moveUp,
  rememberPublished,
  remove,
  type PublishedOrders,
} from './simulated-order';
import { pinsFor, sections, THREAD_CAP } from './threads';
import { TopBar } from './TopBar';
import { useOverlaySync } from './useOverlaySync';

/** A placed pin waiting for its comment; the page is added when it is sent. */
export type Draft = Omit<ThreadAnchorInfo, 'pageKey'>;

const toggleMode = (m: Mode): Mode => (m === 'browse' ? 'comment' : 'browse');

interface RoomViewProps {
  roomId: string;
  me: UserId;
  debug: boolean;
  collab: Collab;
}

/**
 * The room screen (SPEC §12.1): top bar, preview frame, sidebar and HUD over one `Collab`, live or
 * local. Owns the review-side state and keeps the overlay in step with it through `useOverlaySync`.
 */
export function RoomView({ roomId, me, debug, collab }: RoomViewProps) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const collabRef = useRef(collab);
  useEffect(() => {
    collabRef.current = collab;
  }, [collab]);
  /** In local mode, what this tab published through `collab.updatePresence` (HUD, A23). */
  const localPresence = useLocalPresence();
  const [mode, setMode] = useState<Mode>('browse');
  const [device, setDevice] = useState<DeviceId>('desktop');
  const [scale, setScale] = useState(1);
  const [slices, setSlices] = useState<SliceInfo[]>([]);
  /** Per page, the slice order last rendered without `?order` (SPEC §7.6, ADR-007). */
  const [publishedOrders, setPublishedOrders] = useState<PublishedOrders>({});
  const [settled, setSettled] = useState(false);
  const [href, setHref] = useState('');
  /** Pathname from lr:location / lr:slices, tagged with the connection it belongs to. */
  const [loc, setLoc] = useState<{ key: string; epoch: number } | null>(null);
  const epochRef = useRef(-1);
  const [selection, setSelection] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** Thread whose anchor the next click rewrites (SPEC §10.5 Re-attach). */
  const [reattachId, setReattachIdState] = useState<string | null>(null);
  const reattachRef = useRef<string | null>(null);
  const setReattachId = (id: string | null) => {
    reattachRef.current = id;
    setReattachIdState(id);
  };
  /** Esc, from either window: back to browse, no selection, and a pending Re-attach abandoned. */
  const clearAll = () => {
    setMode('browse');
    setSelection(null);
    setReattachId(null);
  };
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(0);
  const [stats, setStats] = useState<Stats | null>(null);
  const uiScale = uiScaleFor(scale);

  const onMessage = useCallback((msg: Exclude<FromOverlay, { type: 'lr:ready' | 'lr:pong' }>) => {
    switch (msg.type) {
      case 'lr:slices':
        setSlices(msg.slices);
        setPublishedOrders((seen) => rememberPublished(seen, msg));
        setSettled(msg.settled);
        setHref(msg.href);
        setLoc({ key: new URL(msg.href).pathname, epoch: epochRef.current });
        break;
      case 'lr:location':
        setLoc({ key: new URL(msg.href).pathname, epoch: epochRef.current });
        break;
      case 'lr:select-slice':
        setSelection(msg.sliceId);
        break;
      case 'lr:place-pin': {
        const placed: Draft = {
          anchor: msg.anchor,
          sliceType: msg.sliceType ?? '',
          viewportWidth: msg.viewportWidth ?? 0,
        };
        const reattaching = reattachRef.current;
        if (reattaching) {
          // Re-attach (SPEC §10.5): the click rewrites the orphaned thread's anchor; no composer.
          const api = collabRef.current.threads;
          const target = api.threads.find((t) => t.id === reattaching);
          api.reattach(reattaching, { ...placed, pageKey: target?.metadata.pageKey ?? '/' });
          setReattachId(null);
        } else {
          setDraft(placed);
        }
        setMode('browse');
        break;
      }
      case 'lr:pin-clicked':
        setSelectedThreadId(msg.threadId);
        break;
      case 'lr:shortcut':
        if (msg.key === 'c') setMode(toggleMode);
        else clearAll();
        break;
      case 'lr:debug-stats':
        setStats({ msPerFrame: msg.msPerFrame, frames: msg.frames, invalid: msg.invalid });
        break;
      case 'lr:pointer':
        collabRef.current.updatePresence({ cursor: msg.anchor }); // Liveblocks throttles to 50 ms (SPEC §4.3)
        break;
    }
  }, []);
  const onInvalid = useCallback(() => setInvalid((n) => n + 1), []);
  const preview = usePreview(iframe, { mode, uiScale, debug, onMessage, onInvalid });
  const { send, state } = preview;
  const connected = state.kind === 'connected';
  const reconnects = state.kind === 'connected' ? state.reconnects : -1;
  useEffect(() => {
    epochRef.current = reconnects;
  }, [reconnects]);
  // The page key of the *current* document: `ready.href` on every connect (a full navigation
  // sends no lr:location), then lr:location / lr:slices from that same connection.
  const readyPath = state.kind === 'connected' ? new URL(state.href).pathname : null;
  const pageKey = readyPath ? (loc?.epoch === reconnects ? loc.key : readyPath) : (loc?.key ?? '/');
  // Threads and the simulated order per page come from the store behind `collab` (local or Liveblocks).
  const { threads } = collab.threads;
  const order = collab.threads.orderFor(pageKey);
  const setOrder = (next: string[] | null) => collab.threads.setOrder(pageKey, next);
  const rendered = useMemo(
    () => [...slices].sort((a, b) => a.index - b.index).map((s) => s.sliceId),
    [slices],
  );
  // The base of every simulated edit and of the "•": the published order, which the page stops
  // rendering once the simulated order is applied (A38). Until this page was seen without `?order`,
  // what it renders stands in.
  const published = publishedOrders[pageKey] ?? rendered;
  // A selection outlives its slice (Remove, navigation): treat it as cleared once the list has settled without it.
  const liveSelection = selection && settled && !rendered.includes(selection) ? null : selection;
  // Presence out (SPEC §11.3): page, selection and viewport; the cursor goes straight from lr:pointer.
  const { updatePresence } = collab;
  useEffect(() => updatePresence({ pageKey }), [pageKey, updatePresence]);
  useEffect(
    () => updatePresence({ selectedSliceId: liveSelection }),
    [liveSelection, updatePresence],
  );
  useEffect(() => updatePresence({ viewport: device }), [device, updatePresence]);
  // Presence in: peers on this page, the full list every time (SPEC §8.5).
  const peers = useMemo(
    () => peersFor([...collab.others, ...fakePeers(slices)], pageKey, collab.status),
    [collab.others, collab.status, slices, pageKey],
  );

  // Review-window shortcuts (SPEC §12.1): the overlay reports the same keys from inside the iframe.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isEditable(e.target)) return;
      if (e.key === 'c' || e.key === 'C') setMode(toggleMode);
      if (e.key === 'Escape') clearAll();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const views = useMemo(
    () => sections(threads, pageKey, slices, settled),
    [threads, pageKey, slices, settled],
  );
  const pins = useMemo(() => pinsFor(views, selectedThreadId), [views, selectedThreadId]);

  useOverlaySync(
    { connected, reconnects, send },
    {
      mode,
      uiScale,
      peers,
      pins,
      draft,
      color: USERS[me].color,
      selection: liveSelection,
      // Held back until this page has reported its published order: the frame always loads it
      // without `?order` (and sending null there is a no-op), so the order is applied only after
      // the capture, even in a tab whose frame loads hidden and reports nothing (A38, ADR-007).
      order: publishedOrders[pageKey] ? order : null,
      pageKey,
    },
  );

  const sendComment = (body: string) => {
    if (!draft) return;
    collab.threads.create({ ...draft, body, pageKey });
    setDraft(null);
  };
  const reattach = (threadId: string) => {
    setDraft(null);
    setReattachId(threadId);
    setMode('comment');
  };
  const resolve = (threadId: string, resolved: boolean) =>
    collab.threads.setResolved(threadId, resolved);
  const selectThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    send({ type: 'lr:scroll-to', target: { kind: 'thread', threadId } });
  };
  // Selection from the parent (HUD rows, SPEC §8.5, §12.2): the overlay draws it through lr:set-selection.
  const selectSlice = (sliceId: string) => {
    setSelection(sliceId);
    send({ type: 'lr:scroll-to', target: { kind: 'slice', sliceId } });
  };
  const capReached = threads.length >= THREAD_CAP; // the whole room, not only this page (SPEC §12.1)

  return (
    <div className="room">
      <TopBar
        roomId={roomId}
        me={me}
        mode={mode}
        onMode={() => setMode(toggleMode)}
        device={device}
        onDevice={setDevice}
        selection={liveSelection}
        onEdit={(action) => {
          if (action === 'reset') return setOrder(null);
          if (!selection) return;
          if (action === 'up') setOrder(moveUp(published, order, selection));
          if (action === 'down') setOrder(moveDown(published, order, selection));
          if (action === 'remove') setOrder(remove(published, order, selection));
        }}
        simulated={isSimulated(published, order)}
        editReady={collab.threads.ready}
        avatars={collab.view.showPeers ? collab.avatars : []}
        localMode={collab.mode === 'local'}
      />
      <ConnectionBar collab={collab} />
      <PreviewPane
        iframeRef={iframe}
        path="/"
        width={deviceWidth(device)}
        state={state}
        onLoad={preview.frameLoaded}
        onScale={setScale}
      />
      <aside className="sidebar" aria-label="Threads">
        <Sidebar
          views={views}
          selectedThreadId={selectedThreadId}
          onSelect={selectThread}
          onResolve={resolve}
          onReattach={reattach}
          connected={connected}
          saveError={collab.threads.saveError}
          pageKey={pageKey}
        />
        {draft && !reattachId && (
          <Composer
            capReached={capReached}
            disabled={!collab.view.canSend}
            localMode={collab.mode === 'local'}
            onSend={sendComment}
            onCancel={() => setDraft(null)}
          />
        )}
        {reattachId && (
          <p className="composer local">
            Click where the thread should live now.{' '}
            <button type="button" className="btn" onClick={() => setReattachId(null)}>
              Cancel
            </button>
          </p>
        )}
      </aside>
      {debug && (
        <Hud
          slices={slices}
          settled={settled}
          href={href}
          invalid={invalid}
          stats={stats}
          state={state.kind}
          onSelectSlice={selectSlice}
          collab={`${collab.mode} · ${collab.status} · ${peers.length} peers · presence ${collab.mode === 'local' ? describeCursor(localPresence) : 'live'}`}
        />
      )}
    </div>
  );
}
