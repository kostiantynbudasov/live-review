import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The overlay is a classic IIFE (SPEC §8.1: `document.currentScript` must exist) built with
// Vite, because the same zod/mini schemas through plain esbuild pull in every locale (SPEC §8.5).
// Budget: 15 KB gzip, checked by `pnpm size` (.size-limit.json, ADR-002).

function build(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

export default defineConfig({
  define: { __LR_BUILD__: JSON.stringify(build()) },
  build: {
    outDir: 'dist/overlay',
    emptyOutDir: true,
    copyPublicDir: false,
    minify: true,
    sourcemap: false,
    target: 'es2022',
    lib: {
      entry: fileURLToPath(new URL('../../packages/overlay/src/index.ts', import.meta.url)),
      name: 'LiveReviewOverlay',
      formats: ['iife'],
      fileName: () => 'v1.js',
    },
  },
});
