import { type Content, isFilled } from '@prismicio/client';
import { PrismicNextLink } from '@prismicio/next';
import type { SliceComponentProps } from '@prismicio/react';

export type PromoBarProps = SliceComponentProps<Content.PromoBarSlice>;

/**
 * A bar fixed to the bottom of the viewport: the `fixed` geometry path and the overlay's bottom
 * occlusion clip (SPEC §9.6). The slice root is the bar itself, with no full-screen
 * backdrop that would take every click; and it has no close control, since an unmounted slice
 * would turn its threads orphaned.
 */
export default function PromoBar({ slice }: PromoBarProps) {
  return (
    <aside
      data-slice-id={slice.id}
      data-slice-type={slice.slice_type}
      data-slice-variation={slice.variation}
      aria-label="Promotion"
      className="fixed inset-x-0 bottom-0 z-40 bg-[#0d0d0d] text-[#f4f4f4]"
    >
      <div className="mx-auto flex min-h-16 w-[calc(100%-48px)] max-w-[1248px] items-center justify-between gap-4 py-3 text-sm">
        {isFilled.keyText(slice.primary.message) && <p>{slice.primary.message}</p>}
        {isFilled.link(slice.primary.link) && (
          <PrismicNextLink
            field={slice.primary.link}
            className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-[#f4f4f4] px-4 font-medium text-[#0d0d0d] hover:bg-white"
          />
        )}
      </div>
    </aside>
  );
}
