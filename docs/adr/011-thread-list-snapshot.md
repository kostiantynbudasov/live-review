# ADR-011: The thread list is the SDK's list merged with a server snapshot

- Status: Accepted

## Context

Open tabs receive new threads over the Liveblocks socket at once. A tab that has just loaded depends on the SDK's thread list (`useThreads`), and with `@liveblocks/react` and `@liveblocks/core` 3.25.2 that list can miss a thread created seconds before the load:

- `useThreads` makes one full list read when it mounts, from a client endpoint that is eventually consistent. In one timed sample the server REST API listed a new thread 1.8 s after Send and the client endpoint 12.8 s after.
- Later reads are deltas (`/threads/delta?since=` the previous read's time), every 5 minutes or on focus. A thread the first read missed is older than `since`, so a delta does not return it while it stays unchanged.
- A socket event for a thread the SDK's store does not hold is dropped, except a new comment.
- The SDK's optimistic reducer skips a thread its store lacks (`if (thread === void 0) break;`), so a Resolve, Reopen or metadata edit through the hooks reaches the server but does not show in that tab.

The scenario is the demo's own: Anna comments, Boris opens the shared link a few seconds later.

### Measurement

Two browser contexts against the dev server, one new room and one comment per trial, every `/api/threads` request in Boris's context aborted so that only the SDK's list could show the thread. Boris reloads as soon as his open tab shows Anna's comment.

| Trial | Reload → connected | Reload → thread in Boris's sidebar |
| ----- | ------------------ | ---------------------------------- |
| 1     | 2.3 s              | not within 60 s                    |
| 2     | 0.8 s              | not within 60 s                    |
| 3     | 2.4 s              | not within 60 s                    |
| 4     | 1.3 s              | not within 60 s                    |
| 5     | 0.8 s              | not within 60 s                    |

Across 9 observations (these five, a request trace and endpoint-race probes) the SDK's first read missed the just-created thread in 7. The figures come from one machine and one Liveblocks project; they show the behaviour, they are not a bound.

## Decision

1. **Snapshot.** `GET /api/threads?room=<id>` (`apps/review/server/threads.ts`) returns the room's threads from the server REST API, which is read-consistent, after the same 24 h check as the auth endpoint. The tab reads it once on load and merges it with the SDK's list; SDK threads win on conflicts, so their edits and resolves show at once (`mergeThreads`, `apps/review/src/room/live-threads.ts`). A thread in the snapshot and absent from the SDK's store is called *snapshot-only*.
2. **Refresh.** While the tab holds a snapshot-only thread, it re-reads the snapshot every 4 s; a tick while the tab is hidden reads nothing. Without a snapshot-only thread there is no timer (`startSnapshotRefresh`, `snapshot-refresh.ts`).
3. **Writes go to whoever holds the thread.** A thread in the SDK's store uses the hooks, which update it optimistically. A snapshot-only thread is written with the room's own calls (`room.markThreadAsResolved`, `markThreadAsUnresolved`, `editThreadMetadata`, public API of `@liveblocks/client`); once the call resolves, the tab patches the thread in its snapshot. A read that started before that patch is dropped, so it cannot show the state from before the write. A failed call changes nothing in the tab.
4. **A failed read keeps the last snapshot.** Only a successful read replaces the list.

## Alternatives rejected

- **The SDK's list alone.** The thread stays missing until the next reload, in the demo's main scenario.
- **A capped refresh** (stop after a minute). Any cap ends before a reload or a new comment brings the thread into the SDK, so the thread stops updating later instead of never.
- **Re-read on the room's comment events** instead of a timer. Fewer reads, but an event lost during a reconnect loses the update, and it adds a second trigger to reason about.
- **Force a second `useThreads` query** to pull the thread into the SDK's store. It depends on how the store shares threads between queries, which is internal, and it reads the same eventually consistent endpoint.
- **Re-read the snapshot right after a write in the tab.** Simple, but one more read per write breaks the bound of one read per 4 s.
- **Patch the snapshot before the server confirms.** A read that starts after the patch but before the server has applied the write would flip the thread back for up to 4 s.

## Consequences

- A tab without a snapshot-only thread, which is every tab that saw its threads arrive over the socket, makes one snapshot read on load and none after.
- A visible tab holding a snapshot-only thread reads `/api/threads` every 4 s until a reload or a new comment in that thread: about 900 reads an hour, each one server function call and two Liveblocks REST calls (`getRoom` for the TTL, then `getThreads`). The endpoint is not rate-limited (README, known limits). The cost is bounded by rate and by visibility, not by duration.
- In a snapshot-only thread another person's Resolve reaches the tab within one tick plus a read; the tab's own Resolve, Reopen or re-attach shows once the room's call returns. Both are asserted by `tests/e2e/snapshot-refresh.spec.ts` with the SDK's miss forced.
- **Assumed, not measured:** the server REST API is read-after-write consistent, so a read that starts after a write's call has returned shows the write. If it is not, the tab can show the old state for up to one tick after its own write and then correct itself; the e2e spec samples that tab every 100 ms for 5 s after each of its writes to catch that.
- The tab writes through two paths, chosen per thread by whether the SDK's store holds it.
- The SDK version is pinned. A later version that brings such a thread in on a socket event would end the snapshot-only state sooner and leave this code idle, not wrong; the measurement above is the thing to repeat on an upgrade.
