/**
 * What the room view needs from a thread store, whoever provides it: the in-memory store of local
 * mode or Liveblocks threads plus Storage (`live-threads.ts`). Orders are per page key (ADR-003,
 * SPEC §11.3).
 */
import { toThreadMetadata, type ThreadAnchorInfo } from '@live-review/protocol';
import { useCallback, useMemo, useState } from 'react';
import type { UserId } from '../config';
import { createThread, type LocalThread } from './threads';

/** A new thread: where it is anchored, and its first comment. */
export type ThreadInput = ThreadAnchorInfo & { body: string };

export interface ThreadsApi {
  /** Every thread of the room, oldest first; the view filters by page. */
  threads: LocalThread[];
  create(input: ThreadInput): void;
  setResolved(id: string, resolved: boolean): void;
  /** Re-attach (SPEC §10.5): rewrite the anchor, keep body and author. */
  reattach(id: string, input: ThreadAnchorInfo): void;
  orderFor(pageKey: string): readonly string[] | null;
  setOrder(pageKey: string, order: string[] | null): void;
  /** The last failure to save a comment, as text for the sidebar (SPEC §12.1), or null. */
  saveError: string | null;
  /** False until the shared order store is loaded (Liveblocks Storage); local mode is always ready. */
  ready: boolean;
}

/** Local mode: threads and orders live in this tab only (SPEC §11.7). */
export function useLocalThreads(me: UserId): ThreadsApi {
  const [threads, setThreads] = useState<LocalThread[]>([]);
  const [orders, setOrders] = useState<Record<string, string[] | null>>({});
  const create = useCallback(
    (input: ThreadInput) => setThreads((ts) => [...ts, createThread(ts, { ...input, author: me })]),
    [me],
  );
  const setResolved = useCallback(
    (id: string, resolved: boolean) =>
      setThreads((ts) => ts.map((t) => (t.id === id ? { ...t, resolved } : t))),
    [],
  );
  const reattach = useCallback(
    (id: string, input: ThreadAnchorInfo) =>
      setThreads((ts) =>
        ts.map((t) => (t.id === id ? { ...t, metadata: toThreadMetadata(input) } : t)),
      ),
    [],
  );
  const orderFor = useCallback((pageKey: string) => orders[pageKey] ?? null, [orders]);
  const setOrder = useCallback(
    (pageKey: string, order: string[] | null) => setOrders((o) => ({ ...o, [pageKey]: order })),
    [],
  );
  return useMemo(
    () => ({
      threads,
      create,
      setResolved,
      reattach,
      orderFor,
      setOrder,
      saveError: null,
      ready: true,
    }),
    [threads, create, setResolved, reattach, orderFor, setOrder],
  );
}
