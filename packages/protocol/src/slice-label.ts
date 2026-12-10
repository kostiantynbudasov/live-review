/** A Prismic slice type as people read it: `mixed_cards` → `Mixed cards` (overlay chips, sidebar badges). */
export function humanizeSliceType(sliceType: string): string {
  const words = sliceType.replace(/[_-]+/g, ' ').trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : sliceType;
}
