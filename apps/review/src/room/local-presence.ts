/**
 * Local mode's presence sink: what this tab would have published. Nothing reads it except the
 * debug HUD, which derives its "presence" line from here, so the line proves the publish call
 * happened, not only that a message arrived (SPEC §13.3).
 */
import { useSyncExternalStore } from 'react';
import type { PresenceData } from './presence';

let current: Partial<PresenceData> = {};
const listeners = new Set<() => void>();

export function recordLocalPresence(patch: Partial<PresenceData>): void {
  current = { ...current, ...patch };
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const get = () => current;

/** The last presence this tab published in local mode. */
export function useLocalPresence(): Partial<PresenceData> {
  return useSyncExternalStore(subscribe, get, get);
}

export function describeCursor(p: Partial<PresenceData>): string {
  if (p.cursor === undefined) return '–';
  if (p.cursor === null) return 'cursor@none';
  return p.cursor.kind === 'slice' ? `cursor@${p.cursor.sliceId.split('$')[0]}` : 'cursor@page';
}
