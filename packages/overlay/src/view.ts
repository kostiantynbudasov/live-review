/**
 * Builds what to draw from the parent's state and the latest measure (SPEC §10.3, §12.2).
 * Pure: it only calls anchor math from the protocol package.
 */
import {
  createAnchor,
  humanizeSliceType,
  resolveAnchor,
  type Anchor,
  type MeasuredSlice,
  type Mode,
  type Peer,
  type Pin,
  type Point,
} from '@live-review/protocol';
import type { HighlightView, Layer, PeerView, PinView, View } from './draw';
import type { Snapshot, TrackedSlice } from './tracker';

export interface ParentState {
  mode: Mode;
  uiScale: number;
  pins: Pin[];
  draft: { anchor: Anchor; color: string } | null;
  peers: Peer[];
  selection: { sliceId: string; color: string } | null;
  localColor: string;
}

export const DEFAULT_PARENT_STATE: ParentState = {
  mode: 'browse',
  uiScale: 1,
  pins: [],
  draft: null,
  peers: [],
  selection: null,
  localColor: '#2563eb',
};

const CHIP_HEIGHT = 20;

export function chipText(slice: TrackedSlice): string {
  return `${humanizeSliceType(slice.sliceType)} · ${slice.index + 1}`;
}

function layerOf(positioning: TrackedSlice['positioning']): Layer {
  return positioning === 'flow' ? 'flow' : 'pinned';
}

/** Keeps the chip inside the viewport and below the sticky inset (ADR-005). */
function chipOffset(slice: TrackedSlice, topInset: number): number {
  const rect = slice.rect!;
  const minTop = layerOf(slice.positioning) === 'flow' ? Math.max(0, topInset) : 0;
  const shift = minTop - rect.top;
  if (shift <= 0) return 0;
  return Math.min(shift, Math.max(0, rect.height - CHIP_HEIGHT));
}

export function measuredMap(snapshot: Snapshot): Map<string, MeasuredSlice> {
  return new Map(snapshot.slices.map((s) => [s.sliceId, s]));
}

export function anchorAt(point: Point, snapshot: Snapshot): Anchor {
  return createAnchor(point, snapshot.slices, snapshot.page);
}

export function sliceUnder(point: Point, snapshot: Snapshot): TrackedSlice | null {
  const anchor = anchorAt(point, snapshot);
  if (anchor.kind !== 'slice') return null;
  return snapshot.slices.find((s) => s.sliceId === anchor.sliceId) ?? null;
}

export function buildView(state: ParentState, snapshot: Snapshot, pointer: Point | null): View {
  const slices = measuredMap(snapshot);
  const byId = new Map(snapshot.slices.map((s) => [s.sliceId, s]));
  const highlights: HighlightView[] = [];

  const hovered = pointer ? sliceUnder(pointer, snapshot) : null;
  if (hovered?.rect) {
    highlights.push({
      key: 'hover',
      sliceId: hovered.sliceId,
      rect: hovered.rect,
      layer: layerOf(hovered.positioning),
      kind: 'hover',
      color: state.localColor,
      chip: chipText(hovered),
      chipOffset: chipOffset(hovered, snapshot.topInset),
    });
  }
  if (state.selection) {
    const s = byId.get(state.selection.sliceId);
    if (s?.rect && s.status === 'visible') {
      highlights.push({
        key: 'selected',
        sliceId: s.sliceId,
        rect: s.rect,
        layer: layerOf(s.positioning),
        kind: 'selected',
        color: state.selection.color,
        chip: hovered?.sliceId === s.sliceId ? '' : chipText(s),
        chipOffset: chipOffset(s, snapshot.topInset),
      });
    }
  }
  for (const peer of state.peers) {
    if (!peer.selectedSliceId) continue;
    const s = byId.get(peer.selectedSliceId);
    if (s?.rect && s.status === 'visible') {
      highlights.push({
        key: `peer:${peer.connectionId}`,
        sliceId: s.sliceId,
        rect: s.rect,
        layer: layerOf(s.positioning),
        kind: 'peer',
        color: peer.color,
        chip: peer.name,
        chipOffset: chipOffset(s, snapshot.topInset) + CHIP_HEIGHT,
      });
    }
  }

  const pins: PinView[] = [];
  for (const pin of state.pins) {
    const r = resolveAnchor(pin.anchor, slices, snapshot.settled, snapshot.page);
    if (r.state !== 'drawn' && r.state !== 'approximate') continue; // hidden, unplaced, orphaned, pending: not drawn
    pins.push({
      threadId: pin.threadId,
      point: r.point,
      layer: r.state === 'drawn' ? layerOf(r.positioning) : 'flow',
      color: pin.color,
      badge: pin.badge ?? '',
      label: pin.label,
      resolved: pin.resolved,
      selected: pin.selected,
      approximate: r.state === 'approximate',
    });
  }

  const peers: PeerView[] = [];
  for (const peer of state.peers) {
    if (!peer.cursor) continue;
    const r = resolveAnchor(peer.cursor, slices, snapshot.settled, snapshot.page);
    if (r.state !== 'drawn' && r.state !== 'approximate') continue;
    peers.push({
      connectionId: peer.connectionId,
      point: r.point,
      layer: r.state === 'drawn' ? layerOf(r.positioning) : 'flow',
      color: peer.color,
      name: peer.name,
      stale: peer.stale === true,
    });
  }

  let draft: View['draft'] = null;
  if (state.draft) {
    const r = resolveAnchor(state.draft.anchor, slices, snapshot.settled, snapshot.page);
    if (r.state === 'drawn' || r.state === 'approximate') {
      draft = {
        point: r.point,
        layer: r.state === 'drawn' ? layerOf(r.positioning) : 'flow',
        color: state.draft.color,
      };
    }
  }

  return {
    mode: state.mode,
    uiScale: state.uiScale,
    topInset: snapshot.topInset,
    bottomInset: snapshot.bottomInset,
    highlights,
    pins,
    peers,
    draft,
    hint: state.mode === 'comment' && pointer ? pointer : null,
  };
}

/** Slice ids worth the ~10 Hz safety net (SPEC §9.8 step 2). */
export function interestingSlices(
  state: ParentState,
  pointer: Point | null,
  snapshot: Snapshot | null,
): string[] {
  const ids = new Set<string>();
  const add = (a: Anchor | null) => {
    if (a?.kind === 'slice') ids.add(a.sliceId);
  };
  for (const p of state.pins) add(p.anchor);
  for (const p of state.peers) {
    add(p.cursor);
    if (p.selectedSliceId) ids.add(p.selectedSliceId);
  }
  if (state.selection) ids.add(state.selection.sliceId);
  if (state.draft) add(state.draft.anchor);
  if (pointer && snapshot) add(anchorAt(pointer, snapshot));
  return [...ids];
}
