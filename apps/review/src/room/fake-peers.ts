import type { SliceInfo } from '@live-review/protocol';
import { USERS } from '../config';
import type { OtherUser } from './presence';

/**
 * Dev-only test seam (`?lr-fake-peer=<slice type>`): a synthetic "Anna" whose cursor and selection
 * sit on that slice, so the peers → `lr:set-peers` → overlay path can be exercised without a
 * Liveblocks key. Never present in production builds.
 */
const FAKE_PEER_TYPE = import.meta.env.DEV
  ? new URLSearchParams(location.search).get('lr-fake-peer')
  : null;
export function fakePeers(slices: SliceInfo[]): OtherUser[] {
  if (!FAKE_PEER_TYPE) return [];
  const target = slices.find((s) => s.sliceType === FAKE_PEER_TYPE);
  if (!target) return [];
  return [
    {
      connectionId: 9999,
      id: 'anna',
      info: USERS.anna,
      presence: {
        pageKey: '/',
        cursor: { kind: 'slice', sliceId: target.sliceId, xRatio: 0.5, yRatio: 0.5 },
        selectedSliceId: target.sliceId,
        viewport: 'desktop',
      },
    },
  ];
}
