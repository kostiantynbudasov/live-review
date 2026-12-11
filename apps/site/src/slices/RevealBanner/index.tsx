'use client';
import { type Content, isFilled } from '@prismicio/client';
import { PrismicRichText, type SliceComponentProps } from '@prismicio/react';
import { useEffect, useRef, useState } from 'react';

export type RevealBannerProps = SliceComponentProps<Content.RevealBannerSlice>;

/**
 * On first intersection it animates `translateY(80px) → 0` over 700 ms, with a "Replay animation"
 * button and a card rotated by -3deg (SPEC §6.4, §9.8 and the rotated-box limit). The only slice
 * that must be a client component: it owns its animation state.
 */
export default function RevealBanner({ slice }: RevealBannerProps) {
  const ref = useRef<HTMLElement>(null);
  /** 'hidden' → 'revealed' transitions; 'reset' jumps back without a transition before a replay. */
  const [phase, setPhase] = useState<'hidden' | 'revealed' | 'reset'>('hidden');
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setPhase('revealed');
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const replay = () => {
    setPhase('reset'); // transition: none, so the card jumps back 80 px…
    requestAnimationFrame(() => requestAnimationFrame(() => setPhase('revealed'))); // …then slides in over 700 ms
  };
  return (
    <section
      ref={ref}
      data-slice-id={slice.id}
      data-slice-type={slice.slice_type}
      data-slice-variation={slice.variation}
      className="lr-reveal mx-auto mt-20 w-[calc(100%-48px)] max-w-[1248px] lg:mt-24"
      data-revealed={phase === 'revealed'}
      data-instant={phase === 'reset'}
    >
      <div className="relative overflow-visible rounded-2xl bg-[#0d0d0d] px-8 py-12 text-white lg:px-12">
        {isFilled.keyText(slice.primary.badge) && (
          <span className="absolute -top-4 right-8 -rotate-3 rounded-md bg-[#ffd43b] px-3 py-1 text-sm font-semibold text-black shadow">
            {slice.primary.badge}
          </span>
        )}
        {isFilled.keyText(slice.primary.heading) && (
          <h2 className="m-0 text-[32px] font-semibold leading-none tracking-[-1.2px]">
            {slice.primary.heading}
          </h2>
        )}
        {isFilled.richText(slice.primary.text) && (
          <div className="mt-4 max-w-[640px] text-neutral-300 [&_p]:m-0">
            <PrismicRichText field={slice.primary.text} />
          </div>
        )}
        <button
          type="button"
          onClick={replay}
          className="mt-8 rounded-full border border-white/40 px-4 py-2 text-sm hover:bg-white hover:text-black"
        >
          Replay animation
        </button>
      </div>
    </section>
  );
}
