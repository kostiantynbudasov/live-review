import type { Mode } from '@live-review/protocol';
import { useEffect, useRef, useState } from 'react';
import { USERS, type UserId } from '../config';
import { LOCAL_MODE_NOTE, type Avatar } from './presence';
import { DEVICES, type DeviceId } from '../preview/devices';

export type EditAction = 'up' | 'down' | 'remove' | 'reset';

interface Props {
  roomId: string;
  me: UserId;
  mode: Mode;
  onMode(): void;
  device: DeviceId;
  onDevice(d: DeviceId): void;
  selection: string | null;
  onEdit(action: EditAction): void;
  simulated: boolean;
  avatars: Avatar[];
  localMode: boolean;
  /** The Simulated edit menu waits for the shared order store (Liveblocks Storage) to load. */
  editReady: boolean;
}

export function TopBar({
  roomId,
  me,
  mode,
  onMode,
  device,
  onDevice,
  selection,
  onEdit,
  simulated,
  avatars,
  localMode,
  editReady,
}: Props) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = new URL(location.href);
    url.searchParams.delete('as');
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable: the URL bar still has the link */
    }
  };
  return (
    <header className="topbar">
      <h1 title={roomId}>{roomId}</h1>
      <button type="button" className="btn" onClick={share}>
        {copied ? 'Link copied' : 'Share room'}
      </button>
      {localMode && (
        <span
          className="local-note"
          title="Add LIVEBLOCKS_SECRET_KEY to .env for presence and shared comments"
        >
          {LOCAL_MODE_NOTE}
        </span>
      )}
      <span className="spacer" />
      <ul className="peers" aria-label="People here">
        {avatars.map((a) => (
          <li
            key={a.connectionId}
            className="avatar"
            style={{ background: a.color }}
            aria-label={a.name}
            title={a.name}
          >
            {a.avatar}
          </li>
        ))}
      </ul>
      <fieldset
        className="seg"
        role="radiogroup"
        aria-label="Device"
        style={{ border: 0, padding: 0, margin: 0 }}
      >
        {DEVICES.map((d) => (
          <label key={d.id}>
            <input
              type="radio"
              name="device"
              value={d.id}
              checked={device === d.id}
              onChange={() => onDevice(d.id)}
            />
            {d.label} {d.width}
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        className="btn"
        aria-pressed={mode === 'comment'}
        onClick={onMode}
        title="Shortcut: C"
      >
        Comment mode
      </button>
      <SimulatedEdit
        selection={selection}
        onEdit={onEdit}
        simulated={simulated}
        editReady={editReady}
      />
      <span className="me">
        <span className="avatar" style={{ background: USERS[me].color }}>
          {USERS[me].avatar}
        </span>
        {USERS[me].name}
      </span>
    </header>
  );
}

function SimulatedEdit({
  selection,
  onEdit,
  simulated,
  editReady,
}: Pick<Props, 'selection' | 'onEdit' | 'simulated' | 'editReady'>) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const act = (a: EditAction) => {
    onEdit(a);
    setOpen(false);
  };
  return (
    <div className="menu" ref={ref}>
      <button
        type="button"
        className="btn"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!editReady}
        title={editReady ? undefined : 'Loading the shared order…'}
        onClick={() => setOpen((o) => !o)}
      >
        Simulated edit{simulated ? ' •' : ''}
      </button>
      {open && (
        <div className="items" role="menu" aria-label="Simulated edit">
          <div className="hint">
            Simulated edit — not saved to Prismic. Acts on the selected slice.
          </div>
          <button type="button" role="menuitem" disabled={!selection} onClick={() => act('up')}>
            Move up
          </button>
          <button type="button" role="menuitem" disabled={!selection} onClick={() => act('down')}>
            Move down
          </button>
          <button type="button" role="menuitem" disabled={!selection} onClick={() => act('remove')}>
            Remove
          </button>
          <button type="button" role="menuitem" onClick={() => act('reset')}>
            Reset to published order
          </button>
        </div>
      )}
    </div>
  );
}
