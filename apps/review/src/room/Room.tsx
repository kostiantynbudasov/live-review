import { useEffect, useMemo, useState } from 'react';
import { isUserId, type UserId } from '../config';
import { probeAuth, type AuthOutcome } from './auth-client';
import { localCollab } from './collab';
import { LiveRoom } from './LiveRoom';
import { failureText, type RoomFailure } from './presence';
import { RoomView } from './RoomView';
import { useLocalThreads } from './threads-api';

export function Room({ roomId }: { roomId: string }) {
  const params = new URLSearchParams(location.search);
  const as = params.get('as');
  if (!isUserId(as)) return <WhoAreYou roomId={roomId} />;
  return <RoomGate roomId={roomId} me={as} debug={params.get('lr-debug') === '1'} />;
}

/**
 * Probes the auth endpoint once (SPEC §11.2): a token means a live Liveblocks room; 503 means
 * no key on this server and the room runs locally (SPEC §11.7); 410 means the room expired.
 */
function RoomGate({ roomId, me, debug }: { roomId: string; me: UserId; debug: boolean }) {
  const [outcome, setOutcome] = useState<AuthOutcome | null>(null);
  const [failure, setFailure] = useState<RoomFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    void probeAuth(roomId, me).then((o) => alive && setOutcome(o));
    return () => {
      alive = false;
    };
  }, [roomId, me, attempt]);
  const retry = () => {
    setOutcome(null);
    setFailure(null);
    setAttempt((n) => n + 1);
  };
  if (failure) return <RoomFailed kind={failure} onRetry={retry} />;
  if (!outcome) return <p className="landing">Joining the room…</p>;
  if (outcome.kind === 'failed') return <RoomFailed kind={outcome.failure} onRetry={retry} />;
  if (outcome.kind === 'local') return <LocalRoom roomId={roomId} me={me} debug={debug} />;
  return (
    <LiveRoom roomId={roomId} me={me} firstToken={outcome.token} onFailure={setFailure}>
      {(collab) => <RoomView roomId={roomId} me={me} debug={debug} collab={collab} />}
    </LiveRoom>
  );
}

/** No key on the server: the same room view over an in-memory thread store (SPEC §11.7). */
function LocalRoom({ roomId, me, debug }: { roomId: string; me: UserId; debug: boolean }) {
  const threads = useLocalThreads(me);
  const collab = useMemo(() => localCollab(threads), [threads]);
  return <RoomView roomId={roomId} me={me} debug={debug} collab={collab} />;
}

function RoomFailed({ kind, onRetry }: { kind: RoomFailure; onRetry(): void }) {
  const text = failureText(kind);
  return (
    <main className="landing">
      <h1 role="alert">{text.title}</h1>
      {text.action === 'Try again' && (
        <p>
          <button type="button" className="btn" onClick={onRetry}>
            Try again
          </button>{' '}
          <a href="/">Start a new room</a>
        </p>
      )}
      {text.action !== 'Try again' && (
        <p>
          <a className="btn" href="/">
            {text.action}
          </a>
        </p>
      )}
    </main>
  );
}

function WhoAreYou({ roomId }: { roomId: string }) {
  const href = (as: UserId) => `/r/${encodeURIComponent(roomId)}?as=${as}`;
  return (
    <main className="landing">
      <h1>Who are you?</h1>
      <div className="open">
        <a className="anna" href={href('anna')}>
          Open as Anna
        </a>
        <a className="boris" href={href('boris')}>
          Open as Boris
        </a>
      </div>
    </main>
  );
}
