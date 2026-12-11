import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SliceZone } from '@prismicio/react';
import { getPage } from '@/content';
import { applyOrder } from '@/review/order';
import { components } from '@/slices';

type Props = {
  params: Promise<{ uid: string }>;
  searchParams: Promise<{ order?: string | string[] }>;
};

export default async function Page({ params, searchParams }: Props) {
  const { uid } = await params;
  const page = await getPage(uid);
  if (!page) notFound();
  const { order } = await searchParams;
  const slices = applyOrder(page.data.slices, order);
  return (
    <>
      <SliceZone slices={slices} components={components} />
      {/* Room under the last slice for a bar fixed to the bottom (`/promo`, SPEC §6.4). Outside
          every slice, so Move up/down of the bar leaves the page unchanged; 112 px covers the bar
          at 390 px wide (104 px) and wider. */}
      {slices.some((s) => s.slice_type === 'promo_bar') && <div aria-hidden className="h-28" />}
    </>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { uid } = await params;
  const page = await getPage(uid);
  return {
    title: page?.data.meta_title ?? uid,
    description: page?.data.meta_description ?? undefined,
  };
}
