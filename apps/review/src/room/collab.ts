/**
 * What the room view needs from collaboration, whoever provides it: Liveblocks (`LiveRoom`) or
 * nobody (local mode, SPEC §11.7). Keeps `RoomView` free of Liveblocks hooks.
 */
import { recordLocalPresence } from './local-presence';
import type { ThreadsApi } from './threads-api';
import {
  connectionView,
  type Avatar,
  type ConnectionStatus,
  type ConnectionView,
  type OtherUser,
  type PresenceData,
} from './presence';

export interface Collab {
  mode: 'local' | 'live';
  status: ConnectionStatus;
  view: ConnectionView;
  /** Every other connection in the room; the room view filters by page with `peersFor`. */
  others: readonly OtherUser[];
  avatars: Avatar[];
  toast: string | null;
  updatePresence(patch: Partial<PresenceData>): void;
  retry(): void;
  threads: ThreadsApi;
}

/** Local mode: presence goes to the HUD sink, threads to the in-memory store (SPEC §11.7). */
export function localCollab(threads: ThreadsApi): Collab {
  return {
    mode: 'local',
    status: 'connected',
    view: connectionView('connected'),
    others: [],
    avatars: [],
    toast: null,
    updatePresence: recordLocalPresence,
    retry: () => {},
    threads,
  };
}
