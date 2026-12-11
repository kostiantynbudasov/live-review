/**
 * The `/api/threads` snapshot as the source of the threads the SDK's store lacks (SPEC §11.6).
 * The SDK's first thread-list read can miss a just-created thread, and later SDK reads and socket
 * events do not bring an unchanged thread in (ADR-011). For such a "snapshot-only" thread the tab
 * re-reads the snapshot every 4 s while visible, for as long as the thread stays snapshot-only,
 * and shows its own writes once the server confirms them. Plain module, tested in Node.
 */
import type { ThreadMetadata } from '@live-review/protocol';
import type { ThreadDataLike } from './live-threads';

/** At most one snapshot read per this many ms, and only while a thread is snapshot-only. */
export const SNAPSHOT_REFRESH_MS = 4000;

/** Threads in the snapshot that the SDK's store does not hold. */
export function snapshotOnlyIds(
  sdk: readonly ThreadDataLike[],
  snapshot: readonly ThreadDataLike[],
): Set<string> {
  const known = new Set(sdk.map((t) => t.id));
  return new Set(snapshot.filter((t) => !known.has(t.id)).map((t) => t.id));
}

/**
 * Calls `read` every `SNAPSHOT_REFRESH_MS`, except while `isHidden()`; a tab that becomes visible
 * reads at the next tick. Returns the stop.
 */
export function startSnapshotRefresh(read: () => void, isHidden: () => boolean): () => void {
  const timer = setInterval(() => {
    if (!isHidden()) read();
  }, SNAPSHOT_REFRESH_MS);
  return () => clearInterval(timer);
}

/** What a confirmed write changes on a thread. */
export type ThreadChange = { resolved?: boolean; metadata?: unknown };

/**
 * Reads into `set`, and applies a write on a snapshot-only thread once the server has confirmed it
 * (the SDK's optimistic update skips a thread its store lacks). A read started before a confirmed
 * write, or before `cancel`, is dropped, so it cannot show the state from before the write. A failed
 * read (`load` gives `null`) keeps the last list, so its threads stay and the refresh goes on.
 */
export function createSnapshotSource(
  load: () => Promise<ThreadDataLike[] | null>,
  set: (update: (list: ThreadDataLike[]) => ThreadDataLike[]) => void,
) {
  let generation = 0;
  return {
    read() {
      const started = generation;
      void load().then((list) => {
        if (list && started === generation) set(() => list);
      });
    },
    async apply(id: string, write: Promise<ThreadChange>) {
      let change: ThreadChange;
      try {
        change = await write;
      } catch {
        return; // not applied on the server: the tab keeps showing the server's state
      }
      generation++;
      set((list) => list.map((t) => (t.id === id ? { ...t, ...change } : t)));
    },
    cancel() {
      generation++;
    },
  };
}

/** The room's own calls a write on a snapshot-only thread uses (public API of `@liveblocks/client`). */
export interface RoomWrites {
  markThreadAsResolved(threadId: string): Promise<void>;
  markThreadAsUnresolved(threadId: string): Promise<void>;
  editThreadMetadata(options: { threadId: string; metadata: ThreadMetadata }): Promise<unknown>;
}

export function writeResolved(
  room: RoomWrites,
  id: string,
  resolved: boolean,
): Promise<ThreadChange> {
  const write = resolved ? room.markThreadAsResolved(id) : room.markThreadAsUnresolved(id);
  return write.then(() => ({ resolved }));
}

/** A re-attach shows the metadata it sent, the complete set the app reads, whatever the response holds. */
export function writeMetadata(
  room: RoomWrites,
  id: string,
  metadata: ThreadMetadata,
): Promise<ThreadChange> {
  return room.editThreadMetadata({ threadId: id, metadata }).then(() => ({ metadata }));
}
