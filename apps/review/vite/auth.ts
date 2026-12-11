import type { Plugin } from 'vite';
import { devHandlers } from '../server/dev.ts';

/** Mounts `/api/liveblocks-auth` and `/api/threads` in dev (SPEC §11.2, §11.6). The handlers live in `server/`. */
export function liveblocksAuth(rootDir: string): Plugin {
  return {
    name: 'live-review:liveblocks-auth',
    apply: 'serve',
    async configureServer(server) {
      const handlers = await devHandlers(server.config.mode, rootDir);
      for (const [path, handler] of Object.entries(handlers))
        server.middlewares.use(path, (req, res) => {
          // Never let a rejection escape: an unhandled one would end the dev server process.
          void (async () => {
            const chunks: Buffer[] = [];
            for await (const chunk of req) chunks.push(chunk as Buffer);
            const init: RequestInit = {
              method: req.method ?? 'GET',
              headers: {
                'content-type': String(req.headers['content-type'] ?? 'application/json'),
              },
            };
            if (chunks.length > 0) init.body = Buffer.concat(chunks);
            const url = `http://${req.headers.host ?? '127.0.0.1'}${req.originalUrl ?? req.url ?? ''}`;
            const response = await handler(new Request(url, init));
            res.statusCode = response.status;
            response.headers.forEach((v, k) => res.setHeader(k, v));
            res.end(Buffer.from(await response.arrayBuffer()));
          })().catch((err: unknown) => {
            console.error('[liveblocks-auth] adapter error:', err);
            if (!res.headersSent) res.statusCode = 500;
            res.end('{"error":"adapter"}');
          });
        });
    },
  };
}
