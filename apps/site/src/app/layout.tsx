import '@/app/globals.css';
import { contentSource } from '@/content';
import { repositoryName } from '@/prismicio';
import { DemoOrderListener } from '@/review/DemoOrderListener';
import { ReviewBridge } from '@/review/ReviewBridge';
import { Analytics } from '@/widgets/Analytics';
import { CookieBanner } from '@/widgets/CookieBanner';
import { PrismicPreview } from '@prismicio/next';
import { draftMode } from 'next/headers';
import { Inter } from 'next/font/google';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter-family' });

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // A Prismic preview opened outside an iframe is also a review: no widgets there either (SPEC §7.5 step 3).
  const { isEnabled: isDraft } = await draftMode();
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans bg-white text-[#0d0d0d] antialiased selection:bg-black selection:text-white">
        <main className="min-h-screen">{children}</main>
        {!isDraft && <CookieBanner />}
        {!isDraft && <Analytics />}
        <ReviewBridge />
        <DemoOrderListener />
        {/* The toolbar script only serves Prismic previews; fixture runs (local, CI) load nothing from prismic.io. */}
        {contentSource() === 'prismic' && <PrismicPreview repositoryName={repositoryName} />}
      </body>
    </html>
  );
}
