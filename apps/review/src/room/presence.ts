/**
 * Presence as the overlay sees it (SPEC §4.3, §11.5): Liveblocks' `others` mapped to protocol
 * peers for the current page, and connection statuses mapped to the texts the room shows.
 * Pure: no hooks, no DOM.
 */
import { peerSchema, type Anchor, type Peer } from '@live-review/protocol';
import { GUEST } from '../users';

export type DeviceName = 'desktop' | 'tablet' | 'mobile';

/** What every connection publishes (SPEC §11.3). A type alias: Liveblocks needs a JSON object type. */
export type PresenceData = {
  pageKey: string | null;
  cursor: Anchor | null;
  selectedSliceId: string | null;
  viewport: DeviceName;
};

export type UserInfo = {
  name: string;
  color: string;
  avatar: string;
};

/** The shape `useOthers()` gives us, narrowed to what the mapping reads. */
export interface OtherUser {
  readonly connectionId: number;
  readonly id?: string | undefined;
  readonly presence: PresenceData;
  readonly info?: UserInfo | undefined;
}

export type ConnectionStatus =
  | 'initial'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

const ANONYMOUS: UserInfo = { name: GUEST.name, color: GUEST.color, avatar: GUEST.avatar };

/**
 * Peers on the same page, as `lr:set-peers` wants them; stale while this tab is reconnecting.
 * Presence comes from any client holding the room URL: a peer that fails the protocol schema is
 * dropped here, so one bad client cannot blank every cursor for everyone.
 */
export function peersFor(
  others: readonly OtherUser[],
  pageKey: string,
  status: ConnectionStatus,
): Peer[] {
  const stale = status === 'reconnecting' || status === 'disconnected';
  const peers: Peer[] = [];
  for (const o of others) {
    if (o.presence?.pageKey !== pageKey) continue;
    const info = o.info ?? ANONYMOUS;
    const candidate = {
      connectionId: o.connectionId,
      name: info.name,
      color: info.color,
      cursor: o.presence.cursor,
      selectedSliceId: o.presence.selectedSliceId,
      ...(stale ? { stale: true } : {}),
    };
    const parsed = peerSchema.safeParse(candidate);
    if (parsed.success) peers.push(parsed.data);
    if (peers.length === 20) break;
  }
  return peers;
}

/**
 * While this tab is reconnecting Liveblocks empties `others`; the peers a person saw a moment
 * ago stay on screen as "(stale)" until the connection is back (SPEC §11.5).
 */
export function visibleOthers(
  status: ConnectionStatus,
  current: readonly OtherUser[],
  lastConnected: readonly OtherUser[],
): readonly OtherUser[] {
  return status === 'connected' ? current : lastConnected;
}

export type Avatar = UserInfo & { connectionId: number };

/** Avatars for the top bar: one per other connection, in connection order. */
export function avatarsFor(others: readonly OtherUser[]): Avatar[] {
  return others.map((o) => ({ ...(o.info ?? ANONYMOUS), connectionId: o.connectionId }));
}

export interface ConnectionView {
  /** `null` when nothing needs saying. */
  bar: { tone: 'amber' | 'red'; text: string; retry: boolean } | null;
  /** The composer's Send is disabled while changes could not sync (SPEC §11.5). */
  canSend: boolean;
  /** Avatars are hidden until connected. */
  showPeers: boolean;
}

export function connectionView(status: ConnectionStatus): ConnectionView {
  switch (status) {
    case 'reconnecting':
      return {
        bar: {
          tone: 'amber',
          text: 'Reconnecting… changes will sync when you’re back',
          retry: false,
        },
        canSend: false,
        showPeers: true,
      };
    case 'disconnected':
      return {
        bar: { tone: 'red', text: 'Disconnected', retry: true },
        canSend: false,
        showPeers: false,
      };
    case 'connected':
      return { bar: null, canSend: true, showPeers: true };
    default:
      return { bar: null, canSend: false, showPeers: false };
  }
}

export type LostConnectionEvent = 'lost' | 'restored' | 'failed';

export function toastFor(event: LostConnectionEvent): string {
  switch (event) {
    case 'lost':
      return 'Connection lost. Trying to reconnect…';
    case 'restored':
      return 'Back online';
    case 'failed':
      return 'Could not reconnect. Reload the page.';
  }
}

export type RoomFailure = 'expired' | 'full' | 'unknown';

/** Liveblocks room errors that end the session (SPEC §12.1): the 11th connection is refused with 4005. */
export function failureForError(err: {
  context: { type: string; code?: unknown };
}): RoomFailure | null {
  if (err.context.type === 'ROOM_CONNECTION_ERROR' && err.context.code === 4005) return 'full';
  return null;
}

/** The top bar's note in a room without a Liveblocks key (SPEC §12.1). */
export const LOCAL_MODE_NOTE = 'Local mode — presence and shared comments need a Liveblocks key';

/** What a failed auth probe or a room error means for the UI (SPEC §12.1). */
export function failureText(kind: RoomFailure): { title: string; action: string } {
  switch (kind) {
    case 'expired':
      return { title: 'This demo room expired', action: 'Start a new room' };
    case 'full':
      return {
        title: 'This room is full (10 people). Start a new room.',
        action: 'Start a new room',
      };
    default:
      return { title: 'Couldn’t join the room', action: 'Try again' };
  }
}
