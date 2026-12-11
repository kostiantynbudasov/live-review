import type { SliceInfo } from '@live-review/protocol';

export interface Stats {
  msPerFrame: number;
  frames: number;
  invalid: number;
}

interface Props {
  slices: SliceInfo[];
  settled: boolean;
  href: string;
  invalid: number;
  stats: Stats | null;
  state: string;
  collab: string;
  /** A row's button selects that slice in the iframe and scrolls to it (SPEC §8.5, §12.2). */
  onSelectSlice(sliceId: string): void;
}

/** `?lr-debug=1` (SPEC §12.2): what the overlay reported, as text a tester can read. */
export function Hud({
  slices,
  settled,
  href,
  invalid,
  stats,
  state,
  collab,
  onSelectSlice,
}: Props) {
  return (
    <div className="hud" data-testid="hud">
      <div>
        bridge: {state} · collab: {collab} · settled: {String(settled)} · invalid messages:{' '}
        <span className="num" data-testid="hud-invalid">
          {invalid}
        </span>{' '}
        · overlay invalid: <span className="num">{stats?.invalid ?? '–'}</span> · ms/frame:{' '}
        <span className="num" data-testid="hud-ms">
          {stats ? stats.msPerFrame.toFixed(2) : '–'}
        </span>{' '}
        · {href}
      </div>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>slice</th>
            <th>via</th>
            <th>status</th>
            <th>positioning</th>
          </tr>
        </thead>
        <tbody>
          {slices.map((s) => (
            <tr key={s.sliceId} data-testid="hud-slice" data-slice-id={s.sliceId}>
              <td>{s.index}</td>
              <td>
                <button
                  type="button"
                  className="hud-select"
                  aria-label={`Select ${s.sliceType}`}
                  onClick={() => onSelectSlice(s.sliceId)}
                >
                  {s.sliceType}
                </button>
                {s.variation && s.variation !== 'default' ? ` (${s.variation})` : ''}
                {s.duplicates ? ` ×${s.duplicates}` : ''}
              </td>
              <td>{s.via}</td>
              <td>{s.status}</td>
              <td>{s.positioning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
