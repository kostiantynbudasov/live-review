#!/usr/bin/env node
/**
 * Documentation that names a path that does not exist sends the next agent (or person) to the
 * wrong place; the release review of 2026-12-11 found 15 such references by hand and no check
 * had caught them (REGULATION rule 5, CHECKS.md).
 *
 *   node scripts/check-docs-paths.mjs
 *
 * Every repository path named in the operational documents (the root Markdown files and `docs/`),
 * in backticks or as a Markdown link target, must exist: relative to the repository root, to the
 * file that names it, or to one of the workspace packages (`server/auth.test.ts` in a paragraph
 * about `apps/review`). A bare file name (`sticky.spec.ts`) must exist somewhere in the repository.
 * A glob must match at least one file. `SPEC.md` is not checked: it also names upstream code
 * (Prismic's and Liveblocks' packages) that is not in this repository.
 *
 * Skipped on purpose: URLs and URL paths (`/about`), the text of a link to a URL, npm packages
 * named in a package.json, placeholders in angle brackets, the git-ignored `.runs/` and the files
 * a pipeline run writes there, a path on a line that says the thing is planned or todo, and a
 * path git ignores (`apps/review/dist/overlay/v1.js`): a build output exists only after a build,
 * so a clean checkout in CI does not have it.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const DOC_GLOBS = ['*.md', 'docs/**/*.md'];
const NOT_CHECKED = new Set(['SPEC.md']);
const WORKSPACES = ['apps/*', 'packages/*', 'tests/*'];
const RUN_FILES = new Set(['criteria.md', 'evidence.md', 'report.md', 'review.md']); // written to .runs/<run-id>/
const PLANNED = /\b(planned|todo|not (yet )?written|does not exist yet)\b/i;
const EXT = /\.(md|mdx|ts|tsx|js|mjs|cjs|json|html|css|ya?ml|txt|png|gif|svg)$/;
const IGNORE = ['**/node_modules/**', '**/dist/**', '**/.next/**', '.runs/**'];

export function checkDocsPaths(root = process.cwd()) {
  const packageDirs = WORKSPACES.flatMap((g) => globSync(g, { cwd: root })).filter((d) =>
    existsSync(join(root, d, 'package.json')),
  );
  const dependencyNames = new Set(
    ['.', ...packageDirs].flatMap((dir) => {
      const pkg = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8'));
      return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies });
    }),
  );
  const isDependency = (token) =>
    [...dependencyNames].some((name) => token === name || token.startsWith(`${name}/`));

  const problems = [];
  const docs = DOC_GLOBS.flatMap((g) => globSync(g, { cwd: root, exclude: IGNORE })).filter(
    (f) => !NOT_CHECKED.has(f),
  );
  for (const doc of docs.sort()) {
    const lines = readFileSync(join(root, doc), 'utf8').split('\n');
    lines.forEach((rawLine, i) => {
      if (PLANNED.test(rawLine)) return;
      const line = rawLine.replace(/\[[^\]]*\]\((?:https?:|mailto:)[^)]*\)/g, ''); // a link to a URL: its text is not a path
      const tokens = [
        ...[...line.matchAll(/`([^`\s]+)`/g)].map((m) => m[1]),
        ...[...line.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)].map((m) => m[1]),
      ];
      for (const token of tokens) {
        if (!looksLikePath(token) || isDependency(token)) continue;
        if (
          !resolves(token, root, dirname(join(root, doc)), packageDirs) &&
          !gitIgnored(token, root, packageDirs)
        ) {
          problems.push(`${doc}:${i + 1}: \`${token}\` does not exist`);
        }
      }
    });
  }
  return problems;
}

function looksLikePath(token) {
  if (/^(https?:|mailto:|#|\/|~|\$|@|<)/.test(token)) return false; // URLs, URL paths, placeholders
  if (/[<>:{}()\\|=,"'…]/.test(token)) return false;
  if (token.startsWith('.runs/') || token === '.runs' || RUN_FILES.has(token)) return false;
  // `api/`, `server/`: a folder of the package the paragraph is about; checked only with a parent.
  if (token.endsWith('/') && !token.slice(0, -1).includes('/') && !token.startsWith('.'))
    return false;
  return token.includes('/') || EXT.test(token);
}

/** True when git ignores the path from the root or a package (a build output); false outside git. */
function gitIgnored(token, root, packageDirs) {
  if (!token.includes('/') || token.includes('*')) return false;
  const candidates = [token, ...packageDirs.map((d) => join(d, token))];
  const r = spawnSync('git', ['check-ignore', '--no-index', ...candidates], { cwd: root });
  return r.status === 0; // 0: one is ignored, 1: none, 128: not a repository
}

function resolves(token, root, docDir, packageDirs) {
  if (!token.includes('/')) {
    return globSync(`**/${token}`, { cwd: root, exclude: IGNORE }).length > 0;
  }
  const bases = [root, docDir, ...packageDirs.map((d) => join(root, d))];
  for (const base of bases) {
    const full = resolve(base, token);
    if (relative(root, full).startsWith('..')) continue; // outside the repository: not ours to check
    if (token.includes('*')) {
      if (globSync(token, { cwd: base }).length > 0) return true;
    } else if (existsSync(full)) {
      return true;
    }
  }
  return false;
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const problems = checkDocsPaths();
  if (problems.length > 0) {
    console.error(
      `Documentation names paths that do not exist (REGULATION rule 5, CHECKS.md):\n  ${problems.join('\n  ')}\n` +
        'Fix the path, delete the reference, or say on the same line that it is planned.',
    );
    process.exit(1);
  }
  console.log('Docs paths: every path named in the root Markdown files and docs/ exists');
}
