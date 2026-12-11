import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { liveblocksAuth } from './vite/auth.ts';
import { overlayDev } from './vite/overlay-dev.ts';

// Always open the review app on 127.0.0.1: the previewed site runs on localhost, so the two are
// different *sites*, not only different ports (SPEC §5.3).
export default defineConfig({
  // SITE_ORIGIN is the one env name for the site's origin (SPEC §14.2), baked in at build time.
  define: {
    'import.meta.env.VITE_SITE_ORIGIN': JSON.stringify(
      process.env.SITE_ORIGIN ?? 'http://localhost:3000',
    ),
  },
  plugins: [
    react(),
    overlayDev(),
    liveblocksAuth(fileURLToPath(new URL('../../', import.meta.url))),
  ],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: { outDir: 'dist', sourcemap: true },
});
