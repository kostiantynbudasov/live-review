/**
 * Liveblocks threads and Storage behind the `ThreadsApi` (SPEC §11.3, §11.4, §11.6). The
 * pure mappers are tested in Node; the hook is exercised by the `@realtime` e2e specs.
 */
import {
  toThreadMetadata,
  type ThreadAnchorInfo,
  type ThreadMetadata,
} from '@live-review/protocol';
import type { CommentBody } from '@liveblocks/client';
import { z } from 'zod/mini';
import {
  useCreateThread,
  useEditThreadMetadata,
  useErrorListener,
  useMarkThreadAsResolved,
  useMarkThreadAsUnresolved,
  useMutation,
  useRoom,
  useStorage,
  useThreads,
} from '@liveblocks/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createSnapshotSource,
  snapshotOnlyIds,
  startSnapshotRefresh,
  writeMetadata,
  writeResolved,
} from './snapshot-refresh';
import type { LocalThread } from './threads';
import type { ThreadInput, ThreadsApi } from './threads-api';

/** The comment body Liveblocks stores: one paragraph of plain text. */
export function bodyFromText(text: string): CommentBody {
  return { version: 1, content: [{ type: 'paragraph', children: [{ text }] }] };
}

/** Reads the plain text back out of any body shape; mentions and links keep their text. */
export function textFromBody(body: unknown): string {
  const content = (body as { content?: unknown } | undefined)?.content;
  if (!Array.isArray(content)) return '';
  return content
    .map((block) =>
      (Array.isArray((block as { children?: unknown }).children)
        ? (block as { children: { text?: unknown }[] }).children
        : []
      )
        .map((c) => (typeof c.text === 'string' ? c.text : ''))
        .join(''),
    )
    .filter(Boolean)
    .join('\n');
}

/** The slice of `ThreadData` the mapping reads. */
export interface ThreadDataLike {
  id: string;
  createdAt: Date | string;
  resolved: boolean;
  metadata: unknown;
  comments: { userId: string; body?: unknown }[];
}

/** Liveblocks threads → the sidebar's model, numbered oldest first within the room. */
export function threadsFromLiveblocks(threads: readonly ThreadDataLike[]): LocalThread[] {
  return [...threads]
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .map((t, i) => ({
      id: t.id,
      number: i + 1,
      author: t.comments[0]?.userId ?? 'guest',
      body: textFromBody(t.comments[0]?.body),
      createdAt: new Date(t.createdAt).getTime(),
      resolved: t.resolved,
      metadata: t.metadata as ThreadMetadata,
    }));
}

/** SPEC §12.1: a failed thread creation on the Free plan is the monthly comment quota. */
export function saveErrorFor(err: { context: { type: string } }): string | null {
  return err.context.type === 'CREATE_THREAD_ERROR'
    ? 'The demo’s monthly comment quota is used up; presence still works'
    : null;
}

/** The order another client wrote into Storage, or null when it is not a list of ids (SPEC §11.3). */
const orderSchema = z.array(z.string().check(z.maxLength(200))).check(z.maxLength(200));
export function parseOrder(value: unknown): string[] | null {
  const parsed = orderSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * The SDK's first thread-list read can miss a thread created seconds before the load, and its later
 * reads do not bring an unchanged one in (ADR-011); the server snapshot (`GET /api/threads`, REST,
 * read-consistent) fills the gap. SDK threads win on conflicts, so their edits and resolves show at once.
 */
export function mergeThreads(
  sdk: readonly ThreadDataLike[],
  snapshot: readonly ThreadDataLike[],
): ThreadDataLike[] {
  const seen = new Set(sdk.map((t) => t.id));
  return [...sdk, ...snapshot.filter((t) => !seen.has(t.id))];
}

/** Only what the mapping reads; a malformed thread is skipped, anything else the REST API sends is dropped. */
const snapshotThreadSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  resolved: z.boolean(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  comments: z.array(z.object({ userId: z.string(), body: z.optional(z.unknown()) })),
});

export function parseSnapshot(body: unknown): ThreadDataLike[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((t) => {
    const parsed = snapshotThreadSchema.safeParse(t);
    return parsed.success ? [parsed.data as ThreadDataLike] : [];
  });
}

/** The room's threads, or `null` when the read failed (a non-OK answer, a network error). */
export async function fetchThreadSnapshot(
  roomId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ThreadDataLike[] | null> {
  try {
    const res = await fetchImpl(`/api/threads?room=${encodeURIComponent(roomId)}`);
    if (!res.ok) return null;
    return parseSnapshot(await res.json());
  } catch {
    return null;
  }
}

export function useLiveThreads(roomId: string): ThreadsApi {
  const { threads: raw } = useThreads();
  const createThread = useCreateThread();
  const editMetadata = useEditThreadMetadata();
  const markResolved = useMarkThreadAsResolved();
  const markUnresolved = useMarkThreadAsUnresolved();
  const room = useRoom();
  // Liveblocks hands a LiveMap to selectors as a readonly record; `null` until Storage has loaded.
  const orders = useStorage((root) => root.orders);
  const [saveError, setSaveError] = useState<string | null>(null);
  useErrorListener((err) => {
    const text = saveErrorFor(err);
    if (text) setSaveError(text);
  });
  const [snapshot, setSnapshot] = useState<ThreadDataLike[]>([]);
  const source = useMemo(
    () => createSnapshotSource(() => fetchThreadSnapshot(roomId), setSnapshot),
    [roomId],
  );
  useEffect(() => {
    source.read();
    return () => source.cancel();
  }, [source]);
  // A thread only the snapshot holds gets no updates from the SDK: re-read every 4 s while the tab
  // is visible, for as long as there is one (SPEC §11.6).
  const onlyInSnapshot = useMemo(() => snapshotOnlyIds(raw ?? [], snapshot), [raw, snapshot]);
  const refreshing = onlyInSnapshot.size > 0;
  useEffect(() => {
    if (!refreshing) return;
    return startSnapshotRefresh(source.read, () => document.visibilityState === 'hidden');
  }, [source, refreshing]);

  const threads = useMemo(
    () => threadsFromLiveblocks(mergeThreads(raw ?? [], snapshot)),
    [raw, snapshot],
  );
  const create = useCallback(
    (input: ThreadInput) => {
      setSaveError(null);
      createThread({ body: bodyFromText(input.body), metadata: toThreadMetadata(input) });
    },
    [createThread],
  );
  // Writes go to whoever holds the thread: the SDK's hooks (optimistic) for its own threads; for a
  // snapshot-only thread, whose optimistic update the SDK skips, the room's call, then the snapshot.
  const setResolved = useCallback(
    (id: string, resolved: boolean) => {
      if (!onlyInSnapshot.has(id)) return resolved ? markResolved(id) : markUnresolved(id);
      void source.apply(id, writeResolved(room, id, resolved));
    },
    [onlyInSnapshot, markResolved, markUnresolved, room, source],
  );
  const reattach = useCallback(
    (id: string, input: ThreadAnchorInfo) => {
      const metadata = toThreadMetadata(input);
      if (!onlyInSnapshot.has(id)) return editMetadata({ threadId: id, metadata });
      void source.apply(id, writeMetadata(room, id, metadata));
    },
    [onlyInSnapshot, editMetadata, room, source],
  );
  const orderFor = useCallback((pageKey: string) => parseOrder(orders?.[pageKey]), [orders]);
  const setOrder = useMutation(({ storage }, pageKey: string, order: string[] | null) => {
    const map = storage.get('orders');
    if (order) map.set(pageKey, order);
    else map.delete(pageKey);
  }, []);
  return useMemo(
    () => ({
      threads,
      create,
      setResolved,
      reattach,
      orderFor,
      setOrder,
      saveError,
      ready: orders !== null,
    }),
    [threads, create, setResolved, reattach, orderFor, setOrder, saveError, orders],
  );
}
