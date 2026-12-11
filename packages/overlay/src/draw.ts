/**
 * The drawing layer (SPEC §9.5, §12.2): a custom element on the top layer with an open shadow
 * root. Elements are keyed in Maps and moved with `transform` only; a box's size is written only
 * when it changes (SPEC §9.5). Nothing here reads layout.
 */
import type { Mode, Point, Rect } from '@live-review/protocol';

export type Layer = 'flow' | 'pinned';

export interface HighlightView {
  key: string;
  sliceId: string;
  rect: Rect;
  layer: Layer;
  kind: 'hover' | 'selected' | 'peer';
  color: string;
  /** Chip text: `Mixed cards · 3` for hover, the peer's name for peer selections. */
  chip: string;
  /** Pushes the chip down so it stays inside the viewport and below the sticky inset. */
  chipOffset: number;
}

export interface PinView {
  threadId: string;
  point: Point;
  layer: Layer;
  color: string;
  badge: string;
  label: string;
  resolved: boolean;
  selected: boolean;
  approximate: boolean;
}

export interface PeerView {
  connectionId: number;
  point: Point;
  layer: Layer;
  color: string;
  name: string;
  stale: boolean;
}

export interface DraftView {
  point: Point;
  layer: Layer;
  color: string;
}

export interface View {
  mode: Mode;
  uiScale: number;
  /** The flow layer is clipped to the band between the stuck top and bottom slices (SPEC §9.6). */
  topInset: number;
  bottomInset: number;
  highlights: HighlightView[];
  pins: PinView[];
  peers: PeerView[];
  draft: DraftView | null;
  /** Comment-mode hint next to the pointer. */
  hint: Point | null;
}

export interface RendererHandlers {
  onChipClick(sliceId: string): void;
  onPinClick(threadId: string): void;
  onCaptureClick(point: Point): void;
}

export interface Renderer {
  host: HTMLElement;
  render(view: View): void;
  /** Applied at once, not on the next frame: a click right after "Comment mode" must hit the capture layer. */
  setMode(mode: Mode): void;
  destroy(): void;
}

export const PIN_SIZE = 28;

const CSS = `
:host{all:initial;position:fixed;inset:0;margin:0;border:0;padding:0;background:none;overflow:visible;pointer-events:none;z-index:2147483647;contain:strict;font:12px/1.2 system-ui,sans-serif;color:#111}
[data-lr=capture]{position:absolute;inset:0;display:none;cursor:crosshair;pointer-events:auto}
:host([data-mode=comment]) [data-lr=capture]{display:block}
[data-lr^=layer]{position:absolute;inset:0}
[data-lr=highlight]{position:absolute;left:0;top:0;box-sizing:border-box;outline:1px solid var(--c);outline-offset:-1px}
[data-lr=highlight][data-kind=selected]{outline-width:2px}
[data-lr=highlight][data-kind=peer]{outline:2px dashed var(--c)}
[data-lr=chip]{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:auto;cursor:pointer;margin:0;border:0;padding:3px 8px;border-radius:0 0 6px 0;background:var(--c);color:#fff;font:600 11px/1.3 system-ui,sans-serif;white-space:nowrap}
[data-lr=highlight][data-kind=peer] [data-lr=chip]{pointer-events:none}
[data-lr=pin],[data-lr=draft]{position:absolute;left:0;top:0;width:${PIN_SIZE}px;height:${PIN_SIZE}px;box-sizing:border-box;margin:0;padding:0;border:2px solid #fff;border-radius:50% 50% 50% 4px;background:var(--c);color:#fff;font:700 11px/1 system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.35)}
[data-lr=pin]{pointer-events:auto;cursor:pointer}
[data-lr=pin][data-resolved=true]{background:#8a8f98}
[data-lr=pin][data-approximate=true]{border-style:dashed}
[data-lr=pin][data-selected=true]{box-shadow:0 0 0 3px #fff,0 0 0 5px var(--c)}
[data-lr=draft]{animation:lr-pulse 1s ease-in-out infinite}
@keyframes lr-pulse{50%{opacity:.45}}
[data-lr=peer]{position:absolute;left:0;top:0;display:flex;align-items:flex-start;gap:2px;transform-origin:0 0;color:var(--c)}
[data-lr=peer][data-stale=true]{opacity:.3}
[data-lr=peer] span,[data-lr=hint]{padding:2px 6px;border-radius:4px;background:var(--c,#111);color:#fff;font:600 11px/1.3 system-ui,sans-serif;white-space:nowrap}
[data-lr=peer] span{margin-top:14px}
[data-lr=hint]{position:absolute;left:0;top:0;transform-origin:0 0}
`;

const ARROW =
  '<svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true"><path d="M1 1l12 8.5-5.5 1L5 17z" fill="currentColor" stroke="#fff"/></svg>';

function translate(x: number, y: number, scale = 1): string {
  return `translate3d(${x}px,${y}px,0)${scale === 1 ? '' : ` scale(${scale})`}`;
}

/** Sets a style property only when it changed, so an unchanged frame writes nothing. */
function setStyle(el: HTMLElement, prop: string, value: string) {
  if (el.style.getPropertyValue(prop) !== value) el.style.setProperty(prop, value);
}
function setData(el: HTMLElement, name: string, value: string) {
  if (el.dataset[name] !== value) el.dataset[name] = value;
}
function setText(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}

export function createRenderer(win: Window, handlers: RendererHandlers): Renderer {
  const doc = win.document;
  const host = doc.createElement('live-review-overlay');
  host.setAttribute(
    'style',
    'position:fixed;inset:0;margin:0;border:0;padding:0;pointer-events:none;z-index:2147483647',
  );
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = CSS;
  const capture = doc.createElement('div');
  capture.dataset.lr = 'capture';
  const layers: Record<Layer, HTMLDivElement> = {
    flow: doc.createElement('div'),
    pinned: doc.createElement('div'),
  };
  layers.flow.dataset.lr = 'layer-flow';
  layers.pinned.dataset.lr = 'layer-pinned';
  const hint = doc.createElement('div');
  hint.dataset.lr = 'hint';
  hint.textContent = 'Click to comment';
  hint.hidden = true;
  shadow.append(style, capture, layers.flow, layers.pinned, hint);

  capture.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    handlers.onCaptureClick({ x: e.clientX, y: e.clientY });
  });

  doc.body.append(host);
  // Top layer, so no z-index war with the site can cover the overlay (SPEC §9.5).
  try {
    host.setAttribute('popover', 'manual');
    (host as HTMLElement & { showPopover?: () => void }).showPopover?.();
  } catch {
    host.removeAttribute('popover');
  }

  const highlights = new Map<string, HTMLDivElement>();
  const pins = new Map<string, HTMLButtonElement>();
  const peers = new Map<number, HTMLDivElement>();
  let draft: HTMLDivElement | null = null;

  function place<T extends HTMLElement>(el: T, layer: Layer) {
    if (el.parentNode !== layers[layer]) layers[layer].append(el);
  }

  function sweep<K>(map: Map<K, HTMLElement>, keep: Set<K>) {
    for (const [k, el] of map) {
      if (!keep.has(k)) {
        el.remove();
        map.delete(k);
      }
    }
  }

  function render(view: View) {
    const s = view.uiScale;
    setData(host, 'mode', view.mode);
    setStyle(
      layers.flow,
      'clip-path',
      view.topInset > 0 || view.bottomInset > 0
        ? `inset(${view.topInset}px 0 ${view.bottomInset}px 0)`
        : 'none',
    );

    const keepH = new Set<string>();
    for (const h of view.highlights) {
      keepH.add(h.key);
      let el = highlights.get(h.key);
      if (!el) {
        el = doc.createElement('div');
        el.dataset.lr = 'highlight';
        const chip = doc.createElement('button');
        chip.type = 'button';
        chip.dataset.lr = 'chip';
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          handlers.onChipClick((el as HTMLDivElement).dataset.sliceId ?? '');
        });
        el.append(chip);
        highlights.set(h.key, el);
      }
      setData(el, 'kind', h.kind);
      setData(el, 'sliceId', h.sliceId);
      setStyle(el, '--c', h.color);
      setStyle(el, 'width', `${h.rect.width}px`);
      setStyle(el, 'height', `${h.rect.height}px`);
      setStyle(el, 'transform', translate(h.rect.left, h.rect.top));
      const chip = el.firstElementChild as HTMLButtonElement;
      setText(chip, h.chip);
      chip.hidden = h.chip === '';
      setStyle(chip, 'transform', translate(0, h.chipOffset, s));
      place(el, h.layer);
    }
    sweep(highlights, keepH);

    const keepP = new Set<string>();
    for (const p of view.pins) {
      keepP.add(p.threadId);
      let el = pins.get(p.threadId);
      if (!el) {
        el = doc.createElement('button');
        el.type = 'button';
        el.dataset.lr = 'pin';
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          handlers.onPinClick((el as HTMLButtonElement).dataset.threadId ?? '');
        });
        pins.set(p.threadId, el);
      }
      setData(el, 'threadId', p.threadId);
      setData(el, 'resolved', String(p.resolved));
      setData(el, 'selected', String(p.selected));
      setData(el, 'approximate', String(p.approximate));
      setStyle(el, '--c', p.color);
      setText(el, p.badge);
      if (el.getAttribute('aria-label') !== p.label) el.setAttribute('aria-label', p.label);
      setStyle(el, 'transform', translate(p.point.x - PIN_SIZE / 2, p.point.y - PIN_SIZE / 2, s));
      place(el, p.layer);
    }
    sweep(pins, keepP);

    const keepPeers = new Set<number>();
    for (const p of view.peers) {
      keepPeers.add(p.connectionId);
      let el = peers.get(p.connectionId);
      if (!el) {
        el = doc.createElement('div');
        el.dataset.lr = 'peer';
        el.innerHTML = `${ARROW}<span></span>`;
        peers.set(p.connectionId, el);
      }
      setStyle(el, '--c', p.color);
      setData(el, 'stale', String(p.stale));
      setText(el.lastElementChild as HTMLElement, p.stale ? `${p.name} (stale)` : p.name);
      setStyle(el, 'transform', translate(p.point.x, p.point.y, s));
      place(el, p.layer);
    }
    sweep(peers, keepPeers);

    if (view.draft) {
      if (!draft) {
        draft = doc.createElement('div');
        draft.dataset.lr = 'draft';
      }
      setStyle(draft, '--c', view.draft.color);
      setStyle(
        draft,
        'transform',
        translate(view.draft.point.x - PIN_SIZE / 2, view.draft.point.y - PIN_SIZE / 2, s),
      );
      place(draft, view.draft.layer);
    } else if (draft) {
      draft.remove();
      draft = null;
    }

    if (view.hint) {
      hint.hidden = false;
      setStyle(hint, 'transform', translate(view.hint.x + 14, view.hint.y + 14, s));
    } else {
      hint.hidden = true;
    }
  }

  return {
    host,
    render,
    setMode: (mode) => setData(host, 'mode', mode),
    destroy() {
      host.remove();
    },
  };
}
