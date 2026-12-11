/**
 * Threads as the sidebar sees them (SPEC §10.5, §11.3): one model for the local in-memory store
 * (no key) and for Liveblocks threads (`live-threads.ts` maps `ThreadData` into it).
 */
import {
  classifyAnchor,
  fromThreadMetadata,
  toThreadMetadata,
  type Anchor,
  type Pin,
  type ResolutionState,
  type SliceInfo,
  type ThreadAnchorInfo,
  type ThreadMetadata,
} from '@live-review/protocol';
import { userInfo } from '../config';

export interface LocalThread {
  id: string;
  number: number;
  /** A user id; `userInfo()` resolves unknown ones to a guest. */
  author: string;
  body: string;
  createdAt: number;
  resolved: boolean;
  metadata: ThreadMetadata;
}

export interface ThreadView extends LocalThread {
  state: ResolutionState;
  anchor: Anchor;
  sliceType: string;
}

export interface Sections {
  open: ThreadView[];
  orphaned: ThreadView[];
  resolved: ThreadView[];
}

/** UI cap per room (SPEC §12.1). */
export const THREAD_CAP = 10;

export function createThread(
  threads: readonly LocalThread[],
  input: ThreadAnchorInfo & { author: string; body: string },
  now = Date.now(),
): LocalThread {
  return {
    id: `t_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    number: threads.length + 1,
    author: input.author,
    body: input.body,
    createdAt: now,
    resolved: false,
    metadata: toThreadMetadata(input),
  };
}

export function statusMap(slices: readonly SliceInfo[]): Map<string, SliceInfo['status']> {
  return new Map(slices.map((s) => [s.sliceId, s.status]));
}

/** Threads of this page, split into the sidebar sections. Orphans are derived, never stored. */
export function sections(
  threads: readonly LocalThread[],
  pageKey: string,
  slices: readonly SliceInfo[],
  settled: boolean,
): Sections {
  const statuses = statusMap(slices);
  const out: Sections = { open: [], orphaned: [], resolved: [] };
  for (const t of threads) {
    const info = fromThreadMetadata(t.metadata);
    if (!info || info.pageKey !== pageKey) continue;
    const state = classifyAnchor(info.anchor, statuses, settled);
    const view: ThreadView = { ...t, state, anchor: info.anchor, sliceType: info.sliceType };
    if (t.resolved) out.resolved.push(view);
    else if (state === 'orphaned') out.orphaned.push(view);
    else out.open.push(view);
  }
  return out;
}

/** The full pin list for the overlay; unplaced, orphaned and pending threads are listed, not drawn (the overlay decides). */
export function pinsFor(views: Sections, selectedThreadId: string | null): Pin[] {
  return [...views.open, ...views.resolved, ...views.orphaned].map((t) => ({
    threadId: t.id,
    anchor: t.anchor,
    label: `Thread ${t.number} by ${userInfo(t.author).name}`,
    badge: `${userInfo(t.author).avatar}${t.number}`,
    color: userInfo(t.author).color,
    resolved: t.resolved,
    selected: t.id === selectedThreadId,
  }));
}
