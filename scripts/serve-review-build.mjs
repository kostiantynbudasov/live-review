#!/usr/bin/env node
/**
 * Serves the built review app the way Vercel runs it, for `pnpm e2e:build` (SPEC §13.4).
 *
 *   node scripts/serve-review-build.mjs      (after `pnpm --filter @live-review/review build`)
 *
 * - Static files from `apps/review/dist`, with the rewrites in `apps/review/vercel.json`.
 * - Each `apps/review/api/<name>.ts` as `/api/<name>`. As on Vercel, every TypeScript file is
 *   transpiled on its own with its import specifiers left as written and loaded by Node's ESM
 *   loader, so an import only Vite could resolve fails here too (the `ERR_MODULE_NOT_FOUND` that
 *   took every production function down; CHECKS.md). A function that fails to load or throws
 *   answers 500 `FUNCTION_INVOCATION_FAILED`, as Vercel does.
 *
 * - Of the headers in `vercel.json`, only the `frame-ancestors` directive of the catch-all CSP, on
 *   every response (SPEC §14.2): it names no origin. The rest of that CSP names the production
 *   site, which a local site on another origin would not match, so it is not applied.
 *
 * Listens on the origin in REVIEW_ORIGIN (default http://127.0.0.1:5173). The functions see this
 * process's environment, so the caller decides whether LIVEBLOCKS_SECRET_KEY is set.
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const APP = resolve(import.meta.dirname, '../apps/review');
const DIST = join(APP, 'dist');
// Inside the package, so bare imports resolve from apps/review/node_modules as on Vercel.
const FUNCTIONS = join(APP, 'node_modules/.live-review/functions');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Transpiles every non-test `.ts` under api/, server/ and src/ file by file into FUNCTIONS. */
function transpileFunctions() {
  const ts = createRequire(join(APP, 'package.json'))('typescript');
  rmSync(FUNCTIONS, { recursive: true, force: true });
  for (const file of globSync(['api/**/*.ts', 'server/**/*.ts', 'src/**/*.ts'], { cwd: APP })) {
    if (file.endsWith('.test.ts') || file.endsWith('.d.ts')) continue;
    const { outputText } = ts.transpileModule(readFileSync(join(APP, file), 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        verbatimModuleSyntax: true,
      },
    });
    const out = join(FUNCTIONS, file.replace(/\.ts$/, '.js'));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, outputText);
  }
  writeFileSync(join(FUNCTIONS, 'package.json'), JSON.stringify({ type: 'module' }));
}

function rewritesFrom({ rewrites = [] }) {
  return rewrites.map(({ source, destination }) => ({
    pattern: new RegExp(`^${source.replace(/:[A-Za-z]+/g, '[^/]+')}$`),
    destination,
  }));
}

/** `{ 'content-security-policy': "frame-ancestors …" }` from the `/(.*)` CSP, or `{}` without one. */
function frameAncestorsFrom({ headers = [] }) {
  const csp = headers
    .find((rule) => rule.source === '/(.*)')
    ?.headers.find((h) => h.key.toLowerCase() === 'content-security-policy')?.value;
  const directive = (csp ?? '')
    .split(';')
    .map((d) => d.trim())
    .find((d) => d.split(/\s+/)[0] === 'frame-ancestors');
  return directive ? { 'content-security-policy': directive } : {};
}

async function callFunction(name, req, origin) {
  const file = join(FUNCTIONS, 'api', `${name}.js`);
  if (!existsSync(file)) return new Response('NOT_FOUND', { status: 404 });
  try {
    const mod = await import(pathToFileURL(file).href);
    const handler = mod[req.method];
    if (typeof handler !== 'function') return new Response(null, { status: 405 });
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers.set(key, value);
    }
    return await handler(
      new Request(new URL(req.url, origin), { method: req.method, headers, body }),
    );
  } catch (err) {
    console.error(`[serve-review-build] /api/${name}:`, err);
    return new Response('A server error has occurred\n\nFUNCTION_INVOCATION_FAILED\n', {
      status: 500,
    });
  }
}

function serveStatic(pathname, rewrites, headers, res) {
  const target = rewrites.find((r) => r.pattern.test(pathname))?.destination ?? pathname;
  const relative = normalize(target === '/' ? '/index.html' : target).replace(/^[/\\]+/, '');
  const file = join(DIST, relative);
  if (!file.startsWith(DIST) || !existsSync(file) || extname(file) === '') {
    res.writeHead(404, headers).end('NOT_FOUND');
    return;
  }
  res.writeHead(200, {
    ...headers,
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
  });
  res.end(readFileSync(file));
}

if (!existsSync(join(DIST, 'index.html'))) {
  console.error(
    'serve-review-build: no apps/review/dist; run `pnpm --filter @live-review/review build` first.',
  );
  process.exit(1);
}
transpileFunctions();
const vercel = JSON.parse(readFileSync(join(APP, 'vercel.json'), 'utf8'));
const rewrites = rewritesFrom(vercel);
const headers = frameAncestorsFrom(vercel);
const origin = new URL(process.env.REVIEW_ORIGIN ?? 'http://127.0.0.1:5173');

createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? '/', origin);
  const fn = /^\/api\/([\w-]+)$/.exec(pathname);
  if (!fn) return serveStatic(decodeURIComponent(pathname), rewrites, headers, res);
  const answer = await callFunction(fn[1], req, origin);
  res.writeHead(answer.status, { ...Object.fromEntries(answer.headers), ...headers });
  res.end(Buffer.from(await answer.arrayBuffer()));
}).listen(Number(origin.port), origin.hostname, () => {
  console.log(`serve-review-build: ${origin.origin} (dist + api/ as functions)`);
});
