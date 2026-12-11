import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SliceZone } from '@prismicio/react';
import { Footer } from '@/components/Footer';
import { getHomepage } from '@/content';
import { applyOrder } from '@/review/order';
import { components } from '@/slices';

type Props = { searchParams: Promise<{ order?: string | string[] }> };

export default async function Home({ searchParams }: Props) {
  const page = await getHomepage();
  if (!page) notFound();
  const { order } = await searchParams;
  return (
    <>
      <SliceZone slices={applyOrder(page.data.slices, order)} components={components} />
      <Footer data={page.data} />
    </>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const page = await getHomepage();
  return {
    title: page?.data.meta_title ?? 'Live Review demo site',
    description: page?.data.meta_description ?? undefined,
  };
}
