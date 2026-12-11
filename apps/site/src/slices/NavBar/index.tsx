import { type Content, isFilled } from '@prismicio/client';
import { PrismicNextLink } from '@prismicio/next';
import type { SliceComponentProps } from '@prismicio/react';
import clsx from 'clsx';

export type NavBarProps = SliceComponentProps<Content.NavBarSlice>;

/**
 * `sticky` variation: `position: sticky; top: 0`, the fixed/sticky geometry path and the
 * occlusion clipping of the overlay (SPEC §6.4, §9.6).
 */
export default function NavBar({ slice }: NavBarProps) {
  const sticky = slice.variation === 'sticky';
  return (
    <nav
      data-slice-id={slice.id}
      data-slice-type={slice.slice_type}
      data-slice-variation={slice.variation}
      aria-label="Site"
      className={clsx('z-30 border-b border-[#ededed] bg-white/95', sticky && 'sticky top-0')}
    >
      <div className="mx-auto flex min-h-16 w-[calc(100%-48px)] max-w-[1248px] items-center justify-between gap-6">
        <a href="/" className="text-lg font-semibold tracking-[-0.5px]">
          {isFilled.keyText(slice.primary.brand) ? slice.primary.brand : 'Demo site'}
        </a>
        <ul className="flex gap-5 text-sm">
          {slice.primary.links.map((item, i) =>
            isFilled.link(item.link) ? (
              <li key={i}>
                <PrismicNextLink field={item.link} className="hover:underline underline-offset-4" />
              </li>
            ) : null,
          )}
        </ul>
      </div>
    </nav>
  );
}
