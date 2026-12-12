# ADR-008: On the SDK's -1 room error, the review app asks the auth endpoint why

- Status: Accepted

## Context

A room expires 24 h after it was created (SPEC §11.1). The auth probe catches that when a room is opened (410 → "This demo room expired"). A room that is already open meets the limit only when `@liveblocks/core` re-authenticates, which it does when its token cache misses. The `authEndpoint` callback then answers `{ error: 'forbidden', reason: 'expired' }`. In `@liveblocks/core` 3.25.2 that becomes an `AuthForbiddenError`, the connection machine stops retrying (status `disconnected`) and fires `ROOM_CONNECTION_ERROR` with code **-1**. The error's `context` is `{ type, code, roomId }`: the reason survives only inside the free-text `message`. Other non-retryable stops fire the same -1 (a token issued twice, a missing WebSocket, a `forbidden` after a 5xx or a network failure).

So a -1 alone does not say whether to show the expired screen or the "Disconnected" bar with Retry.

## Decision

On a `ROOM_CONNECTION_ERROR` with code -1 the review app sends one `POST /api/liveblocks-auth` for the room and the current user (`failureForRoomError` in `apps/review/src/room/auth-client.ts`, called from `useErrorListener` in `LiveRoom.tsx`). A 410 sets the room's failure to `expired`, and `RoomGate` shows "This demo room expired" with "Start a new room". Any other answer leaves the room as it is: the `disconnected` status keeps the red bar with Retry. Code 4005 maps to "room full" without a request.

## Alternatives rejected

- **Parse the SDK's message** (`/Authentication failed: expired/`): no request, but the text is not a documented interface and would break silently on an SDK upgrade.
- **A side channel from the `authEndpoint` closure** (the callback records the last refusal, the error listener reads it): no request, but it couples the provider's callback and the room's listener through shared mutable state, and it says nothing about a -1 that did not come from the callback.

## Consequences

- One extra auth request per -1. A -1 is rare, so the firewall limit of 10 per minute per IP is not at risk. For a live room the answer creates nothing: the room exists, and the minted token is dropped.
- The server, not the SDK's wording, decides the expired screen, for every cause of a -1.
- The expired screen appears at the SDK's next re-auth after the room's 24 h, not at the 24 h mark: the review app keeps no timer for it.
- It appears only while the room still exists. Once the daily cleanup has deleted the room, `getOrCreateRoom` creates an empty room under the same id and answers 200, so an old link opens an empty room (README, known limits).
