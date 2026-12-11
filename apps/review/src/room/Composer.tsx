import { useState } from 'react';

interface Props {
  capReached: boolean;
  /** While reconnecting, Send is disabled instead of queued (SPEC §11.5). */
  disabled?: boolean;
  /** Local mode: no key on the server, so threads stay in this tab (SPEC §11.7). */
  localMode: boolean;
  onSend(body: string): void;
  onCancel(): void;
}

/** Appears after a pin is placed (SPEC §12.1). Live rooms share comments; local mode says so. */
export function Composer({ capReached, disabled = false, localMode, onSend, onCancel }: Props) {
  const [body, setBody] = useState('');
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (body.trim()) onSend(body.trim());
      }}
    >
      {capReached ? (
        <p role="alert">This demo room has reached its 10 threads.</p>
      ) : (
        <textarea
          aria-label="Comment"
          placeholder="Write a comment…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          autoFocus
        />
      )}
      <div className="row">
        {localMode && (
          <span className="local">Comments stay in this tab: sharing needs a Liveblocks key</span>
        )}
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn"
          disabled={capReached || disabled || !body.trim()}
          title={disabled ? 'Reconnecting… Send is available once you are back online' : undefined}
        >
          Send
        </button>
      </div>
    </form>
  );
}
