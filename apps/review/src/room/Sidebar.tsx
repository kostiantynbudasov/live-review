import { userInfo } from '../config';
import { humanizeSliceType } from '@live-review/protocol';
import type { Sections, ThreadView } from './threads';

interface Props {
  views: Sections;
  selectedThreadId: string | null;
  onSelect(threadId: string): void;
  onResolve(threadId: string, resolved: boolean): void;
  onReattach(threadId: string): void;
  connected: boolean;
  saveError: string | null;
  pageKey: string;
}

export function Sidebar({
  views,
  selectedThreadId,
  onSelect,
  onResolve,
  onReattach,
  connected,
  saveError,
  pageKey,
}: Props) {
  const total = views.open.length + views.orphaned.length + views.resolved.length;
  return (
    <div>
      <h2>Threads · {pageKey}</h2>
      {connected && total === 0 && (
        <p className="empty">No comments on this page. Press C and click a slice.</p>
      )}
      {!connected && <p className="empty">Threads appear once the site is connected.</p>}
      {saveError && (
        <p className="empty" role="alert">
          {saveError}
        </p>
      )}
      {views.open.map((t) => (
        <Thread key={t.id} t={t} current={t.id === selectedThreadId} onSelect={onSelect}>
          <button type="button" className="btn" onClick={() => onResolve(t.id, true)}>
            Resolve
          </button>
        </Thread>
      ))}
      {views.orphaned.length > 0 && (
        <section aria-label="Orphaned · slice removed">
          <h2>Orphaned · slice removed</h2>
          {views.orphaned.map((t) => (
            <Thread key={t.id} t={t} current={t.id === selectedThreadId} onSelect={onSelect}>
              <span className="badge">was on {humanizeSliceType(t.sliceType)}</span>
              <button type="button" className="btn" onClick={() => onReattach(t.id)}>
                Re-attach
              </button>
              <button type="button" className="btn" onClick={() => onResolve(t.id, true)}>
                Resolve
              </button>
            </Thread>
          ))}
        </section>
      )}
      {views.resolved.length > 0 && (
        <details>
          <summary>
            <h2 style={{ display: 'inline-block' }}>Resolved · {views.resolved.length}</h2>
          </summary>
          {views.resolved.map((t) => (
            <Thread key={t.id} t={t} current={t.id === selectedThreadId} onSelect={onSelect}>
              <button type="button" className="btn" onClick={() => onResolve(t.id, false)}>
                Reopen
              </button>
            </Thread>
          ))}
        </details>
      )}
    </div>
  );
}

function Thread({
  t,
  current,
  onSelect,
  children,
}: {
  t: ThreadView;
  current: boolean;
  onSelect(id: string): void;
  children: React.ReactNode;
}) {
  const user = userInfo(t.author);
  return (
    <article
      className="thread"
      aria-current={current}
      aria-label={`Thread ${t.number} by ${user.name}`}
    >
      <button type="button" className="thread-open" onClick={() => onSelect(t.id)}>
        <div className="who">
          <span className="avatar" style={{ background: user.color }}>
            {user.avatar}
          </span>
          {user.name} · #{t.number}
        </div>
        <div className="meta">
          {t.state === 'hidden' && 'Hidden at this width · '}
          {t.state === 'approximate' && 'Approximate position · '}
          {t.state === 'unplaced' && "Can't locate on this page · "}
          {t.state === 'pending' && 'Locating… · '}
          {new Date(t.createdAt).toLocaleTimeString()}
        </div>
        <div className="body">{t.body}</div>
      </button>
      <div className="actions">{children}</div>
    </article>
  );
}
