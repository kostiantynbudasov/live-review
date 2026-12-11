import {
  LiveblocksProvider,
  RoomProvider,
  useErrorListener,
  useLostConnectionListener,
  useOthers,
  useRoom,
  useStatus,
  useUpdateMyPresence,
} from '@liveblocks/react';
import { LiveMap } from '@liveblocks/client';
import { useMemo, useState, type ReactNode } from 'react';
import { USERS, type UserId } from '../config';
import { authEndpointFor, failureForRoomError } from './auth-client';
import { useLiveThreads } from './live-threads';
import type { Collab } from './collab';
import { avatarsFor, connectionView, toastFor, visibleOthers, type RoomFailure } from './presence';

interface Props {
  roomId: string;
  me: UserId;
  firstToken: string;
  onFailure(kind: RoomFailure): void;
  children(collab: Collab): ReactNode;
}

/** The only Liveblocks client in the system (SPEC §4.1): presence in, peers out. */
export function LiveRoom({ roomId, me, firstToken, onFailure, children }: Props) {
  const authEndpoint = useMemo(() => authEndpointFor(me, firstToken), [me, firstToken]);
  return (
    <LiveblocksProvider
      authEndpoint={authEndpoint}
      throttle={50}
      lostConnectionTimeout={3000}
      resolveUsers={({ userIds }) =>
        userIds.map((id) => (id in USERS ? USERS[id as UserId] : undefined))
      }
    >
      <RoomProvider
        id={roomId}
        initialPresence={{
          pageKey: null,
          cursor: null,
          selectedSliceId: null,
          viewport: 'desktop',
        }}
        initialStorage={{ orders: new LiveMap<string, string[]>() }}
      >
        <Inside roomId={roomId} me={me} onFailure={onFailure}>
          {children}
        </Inside>
      </RoomProvider>
    </LiveblocksProvider>
  );
}

function Inside({
  roomId,
  me,
  onFailure,
  children,
}: Pick<Props, 'roomId' | 'me' | 'onFailure' | 'children'>) {
  const liveOthers = useOthers();
  const status = useStatus();
  // The last list seen while connected, adjusted during render (React's derived-state pattern).
  const [lastConnected, setLastConnected] = useState(liveOthers);
  if (status === 'connected' && lastConnected !== liveOthers) setLastConnected(liveOthers);
  const others = visibleOthers(status, liveOthers, lastConnected);
  const room = useRoom();
  const updateMyPresence = useUpdateMyPresence();
  const [toast, setToast] = useState<string | null>(null);
  const threads = useLiveThreads(roomId);

  useLostConnectionListener((event) => {
    setToast(toastFor(event));
    if (event !== 'lost') setTimeout(() => setToast(null), 4000);
  });
  useErrorListener((err) => {
    void failureForRoomError(err, roomId, me).then((failure) => failure && onFailure(failure));
  });

  const collab = useMemo<Collab>(
    () => ({
      mode: 'live',
      status,
      view: connectionView(status),
      others,
      avatars: avatarsFor(others),
      toast,
      updatePresence: updateMyPresence, // stable: effects keyed on it do not re-run per peer update
      retry: () => room.reconnect(),
      threads,
    }),
    [others, status, toast, updateMyPresence, room, threads],
  );
  return <>{children(collab)}</>;
}
