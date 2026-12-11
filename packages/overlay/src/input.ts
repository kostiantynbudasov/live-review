/** Pointer and keyboard listeners on the site document (SPEC §8.4). */
import type { Point } from '@live-review/protocol';

export interface InputHandlers {
  onPointer(point: Point | null): void;
  onShortcut(key: 'c' | 'Escape'): void;
}

const EDITABLE = /^(INPUT|TEXTAREA|SELECT)$/;

/** Typing a "c" into a site form must not toggle comment mode (SPEC §8.4). */
export function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (EDITABLE.test(target.tagName)) return true;
  return (target as HTMLElement).isContentEditable === true;
}

export function shortcutFor(e: KeyboardEvent): 'c' | 'Escape' | null {
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  if (e.key === 'Escape') return 'Escape';
  if (e.key === 'c' || e.key === 'C') return 'c';
  return null;
}

export function attachInput(win: Window, handlers: InputHandlers): () => void {
  const doc = win.document;
  const onMove = (e: PointerEvent) => handlers.onPointer({ x: e.clientX, y: e.clientY });
  const onLeave = (e: PointerEvent) => {
    if (e.relatedTarget === null) handlers.onPointer(null);
  };
  const onKey = (e: KeyboardEvent) => {
    const key = shortcutFor(e);
    if (!key || isEditable(e.composedPath()[0] ?? e.target)) return;
    handlers.onShortcut(key);
  };
  doc.addEventListener('pointermove', onMove, { capture: true, passive: true });
  doc.documentElement.addEventListener('pointerleave', onLeave);
  win.addEventListener('keydown', onKey, true);
  return () => {
    doc.removeEventListener('pointermove', onMove, true);
    doc.documentElement.removeEventListener('pointerleave', onLeave);
    win.removeEventListener('keydown', onKey, true);
  };
}
