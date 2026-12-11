import { type Content, isFilled } from '@prismicio/client';
import { PrismicRichText, type SliceComponentProps } from '@prismicio/react';

export type SplitFeatureProps = SliceComponentProps<Content.SplitFeatureSlice>;

/**
 * Multi-root on purpose (SPEC §6.4, §9.7): a fragment of `<section>` + `<aside>` with no wrapper
 * and no `data-slice-id`, so the overlay must find it through the comment markers.
 */
export default function SplitFeature({ slice }: SplitFeatureProps) {
  return (
    <>
      <section
        data-slice-type={slice.slice_type}
        data-slice-variation={slice.variation}
        className="mx-auto mt-20 w-[calc(100%-48px)] max-w-[1248px] lg:mt-24"
      >
        {isFilled.keyText(slice.primary.heading) && (
          <h2 className="m-0 text-[32px] font-semibold leading-none tracking-[-1.2px]">
            {slice.primary.heading}
          </h2>
        )}
        {isFilled.richText(slice.primary.text) && (
          <div className="mt-4 max-w-[640px] text-neutral-600 [&_p]:m-0">
            <PrismicRichText field={slice.primary.text} />
          </div>
        )}
      </section>
      <aside className="mx-auto mt-6 w-[calc(100%-48px)] max-w-[1248px] rounded-lg border border-[#ededed] p-8 lg:ml-[calc(50%+24px)] lg:w-[calc(50%-48px)]">
        {isFilled.keyText(slice.primary.aside_title) && (
          <h3 className="m-0 text-lg font-semibold">{slice.primary.aside_title}</h3>
        )}
        {isFilled.richText(slice.primary.aside_text) && (
          <div className="mt-3 text-sm text-neutral-600 [&_p]:m-0">
            <PrismicRichText field={slice.primary.aside_text} />
          </div>
        )}
      </aside>
    </>
  );
}
