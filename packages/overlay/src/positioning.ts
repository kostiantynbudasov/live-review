/**
 * Classifies how a slice moves with the viewport (SPEC §9.6 step 2). Runs only on structural
 * changes, never per frame: it costs one getComputedStyle per ancestor.
 */
import type { Positioning } from '@live-review/protocol';

const CONTAIN = /\b(paint|layout|strict|content)\b/;
const WILL_CHANGE = /\b(transform|perspective|filter)\b/;

/** Does this element turn `position: fixed` descendants into ordinary positioned boxes? */
export function createsFixedContainingBlock(style: CSSStyleDeclaration): boolean {
  if (style.transform !== 'none' && style.transform !== '') return true;
  if (style.perspective !== 'none' && style.perspective !== '') return true;
  if (style.filter !== 'none' && style.filter !== '') return true;
  const backdrop = style.getPropertyValue('backdrop-filter');
  if (backdrop !== '' && backdrop !== 'none') return true;
  if (CONTAIN.test(style.contain)) return true;
  const containerType = style.getPropertyValue('container-type');
  if (containerType !== '' && containerType !== 'normal') return true;
  if (WILL_CHANGE.test(style.willChange)) return true;
  return false;
}

export function classifyPositioning(el: Element, win: Window = window): Positioning {
  const root = el.ownerDocument.documentElement;
  let node: Element | null = el;
  while (node && node !== root) {
    const style = win.getComputedStyle(node);
    if (style.position === 'sticky') return 'sticky';
    if (style.position === 'fixed') {
      let ancestor = node.parentElement;
      while (ancestor && ancestor !== root) {
        if (createsFixedContainingBlock(win.getComputedStyle(ancestor))) return 'flow';
        ancestor = ancestor.parentElement;
      }
      return 'fixed';
    }
    node = node.parentElement;
  }
  return 'flow';
}
