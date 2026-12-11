import { type Content, isFilled } from '@prismicio/client';
import { PrismicNextImage } from '@prismicio/next';
import { PrismicRichText, type SliceComponentProps } from '@prismicio/react';

export type MixedCardsProps = SliceComponentProps<Content.MixedCardsSlice>;

/**
 * Select-in-group (SPEC §6.3 #1): one repeatable group whose `kind` picks how each item renders.
 * The component ignores the fields that do not apply to the chosen kind. The main GIF slice.
 */
export default function MixedCards({ slice }: MixedCardsProps) {
  return (
    <section
      data-slice-id={slice.id}
      data-slice-type={slice.slice_type}
      data-slice-variation={slice.variation}
      className="mx-auto mt-20 w-[calc(100%-48px)] max-w-[1248px] lg:mt-24"
    >
      {isFilled.richText(slice.primary.heading) && (
        <div className="mb-8 text-[32px] font-semibold leading-none tracking-[-1.2px] [&_h2]:m-0">
          <PrismicRichText field={slice.primary.heading} />
        </div>
      )}
      <ul className="grid gap-6 md:grid-cols-3">
        {slice.primary.items.map((item, i) => (
          <li
            key={i}
            className="min-h-[220px] overflow-hidden rounded-lg bg-[#f4f4f4] p-8"
            data-kind={item.kind}
          >
            <Card item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Card({ item }: { item: Content.MixedCardsSliceDefaultPrimaryItemsItem }) {
  switch (item.kind) {
    case 'Quote':
      return (
        <figure className="m-0 flex h-full flex-col justify-between gap-6">
          <blockquote className="m-0 text-xl leading-snug tracking-[-0.5px]">
            “{item.quote_text}”
          </blockquote>
          <figcaption className="text-sm text-neutral-500">— {item.quote_author}</figcaption>
        </figure>
      );
    case 'Stat':
      return (
        <div className="flex h-full flex-col justify-between gap-6">
          <div className="text-6xl font-bold tracking-[-3px]">{item.stat_value}</div>
          <div className="text-sm text-neutral-500">{item.stat_label}</div>
        </div>
      );
    case 'Image':
      return isFilled.image(item.image) ? (
        <PrismicNextImage
          field={item.image}
          className="-m-8 block h-[calc(100%+64px)] w-[calc(100%+64px)] object-cover"
          fallbackAlt=""
        />
      ) : (
        <div className="-m-8 h-[calc(100%+64px)] bg-[#ededed]" aria-hidden="true" />
      );
    default:
      return null;
  }
}
