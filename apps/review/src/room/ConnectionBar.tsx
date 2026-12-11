import type { Collab } from './collab';

/** SPEC §11.5: amber while reconnecting, red with Retry when disconnected, toasts for lost/restored. */
export function ConnectionBar({ collab }: { collab: Collab }) {
  const bar = collab.view.bar;
  return (
    <>
      {bar && (
        <div className={`connection ${bar.tone}`} role="status">
          {bar.text}
          {bar.retry && (
            <button type="button" className="btn" onClick={collab.retry}>
              Retry
            </button>
          )}
        </div>
      )}
      {collab.toast && (
        <div className="toast" role="status">
          {collab.toast}
        </div>
      )}
    </>
  );
}
