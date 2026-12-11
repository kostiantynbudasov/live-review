import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';

/**
 * Serves `/overlay/v1.js` in dev by building the overlay IIFE in watch mode into
 * `node_modules/.live-review/overlay` and streaming it from there. One `pnpm dev` process, no
 * second terminal (SPEC §5.2). Not through `public/`: Vite scans that once, and a rebuild that
 * empties the folder would leave the SPA fallback answering with index.html.
 */
export function overlayDev(): Plugin {
  const outDir = fileURLToPath(new URL('../node_modules/.live-review/overlay/', import.meta.url));
  return {
    name: 'live-review:overlay-dev',
    apply: 'serve',
    async configureServer(server) {
      const watcher = await build({
        configFile: fileURLToPath(new URL('../vite.overlay.config.ts', import.meta.url)),
        logLevel: 'warn',
        build: { outDir, emptyOutDir: false, watch: {} },
      });
      server.httpServer?.once('close', () => {
        if ('close' in watcher) void watcher.close();
      });
      server.middlewares.use('/overlay/v1.js', async (_req, res) => {
        try {
          const body = await readFile(`${outDir}v1.js`);
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(body);
        } catch {
          res.statusCode = 503;
          res.end('// overlay is still building');
        }
      });
    },
  };
}
