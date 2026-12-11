import { type Content, isFilled, type LinkField, type RichTextField } from '@prismicio/client';
import { PrismicNextLink } from '@prismicio/next';
import { PrismicRichText, type SliceComponentProps } from '@prismicio/react';

export type CallToActionProps = SliceComponentProps<Content.CallToActionSlice>;

/**
 * `default` holds its own fields; `shared` links a reusable `cta_block` document and renders the
 * fields fetched through the relationship (SPEC §6.3 #2).
 */
export default function CallToAction({ slice }: CallToActionProps) {
  let title: string | null = null;
  let text: RichTextField | null = null;
  let button: LinkField | null = null;
  if (slice.variation === 'shared') {
    const block = slice.primary.block;
    if (isFilled.contentRelationship(block) && block.data) {
      title = block.data.title ?? null;
      text = block.data.text ?? null;
      button = block.data.button ?? null;
    }
  } else {
    title = slice.primary.title ?? null;
    text = slice.primary.text;
    button = slice.primary.button;
  }
  return (
    <section
      data-slice-id={slice.id}
      data-slice-type={slice.slice_type}
      data-slice-variation={slice.variation}
      className="mx-auto mt-20 w-[calc(100%-48px)] max-w-[1248px] lg:mt-24"
    >
      <div className="flex min-h-40 flex-col items-start justify-between gap-6 rounded-2xl bg-[#f8f8f8] px-8 py-10 sm:flex-row sm:items-center lg:px-12 lg:py-[60px]">
        <div>
          {title && <h2 className="m-0 text-[28px] leading-tight tracking-[-1.12px]">{title}</h2>}
          {text && isFilled.richText(text) && (
            <div className="mt-2 text-neutral-600 [&_p]:m-0">
              <PrismicRichText field={text} />
            </div>
          )}
          {slice.variation === 'shared' && (
            <p className="mt-3 text-xs text-neutral-400">
              Shared block · edited once, shown everywhere
            </p>
          )}
        </div>
        {button && isFilled.link(button) && (
          <PrismicNextLink
            field={button}
            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full bg-[#0d0d0d] px-4 py-2 text-sm text-[#f4f4f4] hover:bg-zinc-700"
          />
        )}
      </div>
    </section>
  );
}
