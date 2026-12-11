import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';
import { allowlistFromEnv } from './src/review/allowlist';

// Only the review app may frame the site (SPEC §7.4). /blocked refuses every frame, to demo the
// review app's Blocked state. The same exact origins gate the overlay on the client (SPEC §7.4).
const review = allowlistFromEnv().origins.join(' ');

const nextConfig: NextConfig = {
  // The pnpm store lives at the monorepo root, so that is the workspace root Turbopack may compile from.
  turbopack: { root: fileURLToPath(new URL('../../', import.meta.url)) },
  images: { remotePatterns: [{ protocol: 'https', hostname: 'images.prismic.io' }] },
  async headers() {
    return [
      {
        source: '/blocked',
        headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }],
      },
      {
        source: '/((?!blocked$).*)',
        headers: [{ key: 'Content-Security-Policy', value: `frame-ancestors 'self' ${review}` }],
      },
    ];
  },
};

export default nextConfig;
