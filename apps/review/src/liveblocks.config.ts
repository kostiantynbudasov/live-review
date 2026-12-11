import type { LiveMap } from '@liveblocks/client';
import type { ThreadMetadata } from '@live-review/protocol';
import type { UserId } from './config';
import type { PresenceData, UserInfo } from './room/presence';

// Shapes shared by every Liveblocks hook in the app (SPEC §11.3). Thread metadata is flat
// (booleans, strings and numbers only); the simulated order is kept per page key (SPEC §11.3).
declare global {
  interface Liveblocks {
    Presence: PresenceData;
    Storage: { orders: LiveMap<string, string[]> };
    UserMeta: { id: UserId; info: UserInfo };
    ThreadMetadata: ThreadMetadata;
  }
}
