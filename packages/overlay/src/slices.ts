/**
 * Slice detection (SPEC §9.1): `data-slice-id` attributes first, then `prismic-slice-start/end`
 * comment markers paired into a DOM `Range` that spans parents in document order (SPEC §9.7).
 */
export type Via = 'attribute' | 'markers';

export interface DiscoveredSlice {
  sliceId: string;
  sliceType: string;
  variation: string | undefined;
  /** Position in document order among discovered slices. */
  index: number;
  via: Via;
  /** Root elements (attribute path). Empty on the markers path. */
  elements: Element[];
  /** From after the start marker to before the end marker (markers path). */
  range: Range | null;
  /** How many times this instance id appears on the page (SPEC §10.6). */
  duplicates: number;
}

const MARKER = /^prismic-slice-(start|end):(.+)$/;

interface MarkerPair {
  start: Comment;
  end: Comment;
}

/** Pairs start/end markers with a stack, so nested or interleaved pairs still match by id. */
export function findMarkerPairs(root: Node): Map<string, MarkerPair[]> {
  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const open: { id: string; node: Comment }[] = [];
  const pairs = new Map<string, MarkerPair[]>();
  let node = walker.nextNode();
  while (node) {
    const m = MARKER.exec((node as Comment).data);
    if (m) {
      const [, kind, id] = m as unknown as [string, 'start' | 'end', string];
      if (kind === 'start') {
        open.push({ id, node: node as Comment });
      } else {
        for (let i = open.length - 1; i >= 0; i--) {
          if (open[i]!.id === id) {
            const start = open[i]!.node;
            open.splice(i, 1);
            const list = pairs.get(id) ?? [];
            list.push({ start, end: node as Comment });
            pairs.set(id, list);
            break;
          }
        }
      }
    }
    node = walker.nextNode();
  }
  return pairs;
}

function rangeBetween(doc: Document, pair: MarkerPair): Range {
  const range = doc.createRange();
  range.setStartAfter(pair.start);
  range.setEndBefore(pair.end);
  return range;
}

/** The first element at least partly inside the range, in document order. */
export function firstElementIn(range: Range): Element | null {
  const common = range.commonAncestorContainer;
  const root = common.nodeType === Node.ELEMENT_NODE ? (common as Element) : common.parentElement;
  if (!root) return null;
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();
  while (node) {
    if (range.intersectsNode(node)) return node as Element;
    node = walker.nextNode();
  }
  return null;
}

/** `mixed_cards$f1d2…` → `mixed_cards`: the id shape from SPEC §3. */
export function typeFromId(sliceId: string): string {
  const i = sliceId.indexOf('$');
  return i > 0 ? sliceId.slice(0, i) : sliceId;
}

function typeOf(
  el: Element | null,
  sliceId: string,
): { sliceType: string; variation: string | undefined } {
  const sliceType = el?.getAttribute('data-slice-type') ?? typeFromId(sliceId);
  const variation = el?.getAttribute('data-slice-variation') ?? undefined;
  return { sliceType, variation };
}

export function discoverSlices(doc: Document = document): DiscoveredSlice[] {
  const found = new Map<string, { slice: Omit<DiscoveredSlice, 'index'>; firstNode: Node }>();

  // 1. Attribute path: all roots with the same id are one slice (multi-root slices tag every root).
  const byId = new Map<string, Element[]>();
  for (const el of doc.querySelectorAll('[data-slice-id]')) {
    const id = el.getAttribute('data-slice-id');
    if (!id) continue;
    const list = byId.get(id) ?? [];
    list.push(el);
    byId.set(id, list);
  }
  for (const [sliceId, elements] of byId) {
    const first = elements[0]!;
    found.set(sliceId, {
      slice: {
        sliceId,
        ...typeOf(first, sliceId),
        via: 'attribute',
        elements,
        range: null,
        duplicates: 1,
      },
      firstNode: first,
    });
  }

  // 2. Markers path, only for ids the attribute path did not provide (attribute takes priority).
  if (doc.body) {
    for (const [sliceId, pairs] of findMarkerPairs(doc.body)) {
      const existing = found.get(sliceId);
      if (existing) {
        existing.slice.duplicates = pairs.length; // several roots are one slice; several marker pairs are copies
        continue;
      }
      const pair = pairs[0]!;
      const range = rangeBetween(doc, pair);
      found.set(sliceId, {
        slice: {
          sliceId,
          ...typeOf(firstElementIn(range), sliceId),
          via: 'markers',
          elements: [],
          range,
          duplicates: pairs.length,
        },
        firstNode: pair.start,
      });
    }
  }
  const ordered = [...found.values()].sort((a, b) =>
    a.firstNode.compareDocumentPosition(b.firstNode) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
  );
  return ordered.map(({ slice }, index) => ({ ...slice, index }));
}
