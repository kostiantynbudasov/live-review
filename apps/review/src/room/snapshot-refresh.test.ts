import type { ThreadMetadata } from '@live-review/protocol';
import { fetchThreadSnapshot, type ThreadDataLike } from './live-threads';
import {
  createSnapshotSource,
  SNAPSHOT_REFRESH_MS,
  snapshotOnlyIds,
  startSnapshotRefresh,
  writeMetadata,
  writeResolved,
} from './snapshot-refresh';

const thread = (id: string, resolved = false): ThreadDataLike => ({
  id,
  createdAt: '2026-12-13T10:00:00Z',
  resolved,
  metadata: { sliceId: 'hero$1' },
  comments: [],
});

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A snapshot source whose reads the test answers one by one; `list` is what the tab shows. */
function harness() {
  let list: ThreadDataLike[] = [];
  const reads: ReturnType<typeof deferred<ThreadDataLike[] | null>>[] = [];
  const source = createSnapshotSource(
    () => {
      const d = deferred<ThreadDataLike[] | null>();
      reads.push(d);
      return d.promise;
    },
    (update) => {
      list = update(list);
    },
  );
  return { source, reads, shown: () => list };
}

describe('[spec 11.6] the snapshot re-read schedule', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('re-reads once every 4 s while visible, with no cap, and stops when stopped', () => {
    const read = vi.fn();
    const stop = startSnapshotRefresh(read, () => false);
    vi.advanceTimersByTime(SNAPSHOT_REFRESH_MS - 1);
    expect(read).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1);
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30 * 60_000); // half an hour: 450 more, never two within 4 s
    expect(read).toHaveBeenCalledTimes(451);
    stop();
    vi.advanceTimersByTime(60_000);
    expect(read).toHaveBeenCalledTimes(451);
  });

  it('reads nothing while the tab is hidden and resumes at the next tick once visible', () => {
    const read = vi.fn();
    let hidden = true;
    const stop = startSnapshotRefresh(read, () => hidden);
    vi.advanceTimersByTime(60_000);
    expect(read).toHaveBeenCalledTimes(0);
    hidden = false;
    vi.advanceTimersByTime(SNAPSHOT_REFRESH_MS);
    expect(read).toHaveBeenCalledTimes(1);
    stop();
  });

  it('a tab re-reads only while it holds a thread the SDK lacks', () => {
    expect([...snapshotOnlyIds([thread('a')], [thread('a'), thread('b')])]).toEqual(['b']);
    expect(snapshotOnlyIds([thread('a'), thread('b')], [thread('a')]).size).toBe(0);
    expect(snapshotOnlyIds([], []).size).toBe(0);
  });
});

describe('[spec 11.6] writes on a snapshot-only thread', () => {
  it('shows a read once it lands', async () => {
    const { source, reads, shown } = harness();
    source.read();
    reads[0]!.resolve([thread('a')]);
    await Promise.resolve();
    expect(shown().map((t) => t.id)).toEqual(['a']);
  });

  it('a confirmed Resolve shows at once, and a read started before it cannot flip it back', async () => {
    const { source, reads, shown } = harness();
    source.read();
    reads[0]!.resolve([thread('a')]);
    await Promise.resolve();
    source.read(); // in flight while the server applies the Resolve
    await source.apply('a', Promise.resolve({ resolved: true }));
    expect(shown()[0]?.resolved).toBe(true);
    reads[1]!.resolve([thread('a', false)]); // stale: read before the Resolve landed
    await Promise.resolve();
    expect(shown()[0]?.resolved).toBe(true);
    source.read(); // started after: the server's state
    reads[2]!.resolve([thread('a', true)]);
    await Promise.resolve();
    expect(shown()[0]?.resolved).toBe(true);
  });

  it('a confirmed re-attach replaces the metadata with the one the server returned', async () => {
    const { source, reads, shown } = harness();
    source.read();
    reads[0]!.resolve([thread('a'), thread('b')]);
    await Promise.resolve();
    await source.apply('b', Promise.resolve({ metadata: { sliceId: 'card_grid$3' } }));
    expect(shown().map((t) => [t.id, t.metadata])).toEqual([
      ['a', { sliceId: 'hero$1' }],
      ['b', { sliceId: 'card_grid$3' }],
    ]);
  });

  it('a failed write changes nothing; the next read shows the server', async () => {
    const { source, reads, shown } = harness();
    source.read();
    reads[0]!.resolve([thread('a')]);
    await Promise.resolve();
    await source.apply('a', Promise.reject(new Error('403')));
    expect(shown()[0]?.resolved).toBe(false);
  });

  it('cancel drops reads in flight, so an unmounted tab sets nothing', async () => {
    const { source, reads, shown } = harness();
    source.read();
    source.cancel();
    reads[0]!.resolve([thread('a')]);
    await Promise.resolve();
    expect(shown()).toEqual([]);
  });
});

describe('[spec 11.6] a failed snapshot read', () => {
  it('a non-OK answer or a network error is a failed read, not an empty room', async () => {
    const answer = (status: number) =>
      (async () =>
        new Response(JSON.stringify({ error: 'upstream' }), { status })) as unknown as typeof fetch;
    expect(await fetchThreadSnapshot('lr-demo:abcdefghijklmnop', answer(502))).toBeNull();
    expect(await fetchThreadSnapshot('lr-demo:abcdefghijklmnop', answer(410))).toBeNull();
    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await fetchThreadSnapshot('lr-demo:abcdefghijklmnop', offline)).toBeNull();
    const ok = (async () =>
      new Response(JSON.stringify({ data: [] }), { status: 200 })) as unknown as typeof fetch;
    expect(await fetchThreadSnapshot('lr-demo:abcdefghijklmnop', ok)).toEqual([]);
  });

  it('keeps the last snapshot, so the thread stays snapshot-only and the refresh keeps running', async () => {
    const { source, reads, shown } = harness();
    source.read();
    reads[0]!.resolve([thread('a')]);
    await Promise.resolve();
    source.read();
    reads[1]!.resolve(null); // 502, timeout or offline
    await Promise.resolve();
    expect(shown()).toEqual([thread('a')]);
    expect([...snapshotOnlyIds([], shown())]).toEqual(['a']);
    source.read();
    reads[2]!.resolve([thread('a', true)]);
    await Promise.resolve();
    expect(shown()[0]?.resolved).toBe(true);
  });
});

describe('[spec 11.6] the room calls behind a write on a snapshot-only thread', () => {
  const sent: ThreadMetadata = {
    pageKey: '/',
    anchorKind: 'slice',
    sliceId: 'card_grid$3',
    sliceType: 'card_grid',
    xRatio: 0.5,
    yRatio: 0.5,
    viewportWidth: 1440,
  };
  const room = () => ({
    markThreadAsResolved: vi.fn(async () => {}),
    markThreadAsUnresolved: vi.fn(async () => {}),
    // Whatever the server answers, the tab shows what it sent.
    editThreadMetadata: vi.fn(async () => ({}) as unknown as ThreadMetadata),
  });

  it('a re-attach patches the thread with the metadata that was sent, not the response body', async () => {
    const r = room();
    expect(await writeMetadata(r, 'a', sent)).toEqual({ metadata: sent });
    expect(r.editThreadMetadata).toHaveBeenCalledWith({ threadId: 'a', metadata: sent });
  });

  it('Resolve and Reopen call the matching room method and patch `resolved`', async () => {
    const r = room();
    expect(await writeResolved(r, 'a', true)).toEqual({ resolved: true });
    expect(await writeResolved(r, 'a', false)).toEqual({ resolved: false });
    expect(r.markThreadAsResolved).toHaveBeenCalledWith('a');
    expect(r.markThreadAsUnresolved).toHaveBeenCalledWith('a');
  });
});
