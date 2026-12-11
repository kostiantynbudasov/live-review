import { useState } from 'react';
import { isRoomId, newRoomId } from './room-id';

/** Landing (SPEC §12.1): a fresh room per visit, kept in the URL so a refresh keeps it. */
export function Landing() {
  const [room, setRoom] = useState(() => {
    const fromUrl = new URLSearchParams(location.search).get('room');
    if (isRoomId(fromUrl)) return fromUrl;
    const id = newRoomId();
    history.replaceState(null, '', `/?room=${encodeURIComponent(id)}`);
    return id;
  });
  const href = (as: 'anna' | 'boris') => `/r/${encodeURIComponent(room)}?as=${as}`;
  const regenerate = () => {
    const id = newRoomId();
    history.replaceState(null, '', `/?room=${encodeURIComponent(id)}`);
    setRoom(id);
  };
  return (
    <main className="landing">
      <h1>Live Review</h1>
      <p className="pitch">
        Review a live website together: see each other&apos;s cursors and leave comments that stay
        attached to the section they are about, even when the page changes.
      </p>
      <p className="tech">
        Slice-anchored comments and live presence on a real headless-CMS site, inside a cross-origin
        review app.
      </p>
      <div className="open">
        <a className="anna" href={href('anna')} target="_blank" rel="noopener">
          Open as Anna
        </a>
        <a className="boris" href={href('boris')} target="_blank" rel="noopener">
          Open as Boris
        </a>
        <button type="button" className="btn" onClick={regenerate}>
          Start a new room
        </button>
      </div>
      <p className="note">
        Room <code>{room}</code>. Both links open the same room in a new tab. The demo&apos;s
        comment quota is shared by all visitors, so please keep it to a few comments.{' '}
        <a href="https://github.com/kostiantynbudasov/live-review#how-it-works">How it works</a>
      </p>
    </main>
  );
}
