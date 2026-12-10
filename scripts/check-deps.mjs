#!/usr/bin/env node
/**
 * ADR-002: dependencies point one way, protocol ← overlay ← review, and the site stands alone.
 *
 * Two checks per workspace package:
 * 1. package.json dependencies stay inside the allowed set.
 * 2. Source imports do not reach a forbidden module (a devDependency hoisted by pnpm would
 *    otherwise let `packages/overlay` import React without package.json noticing).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SCOPE = '@live-review/';

/** Allowed runtime dependencies per package, and import prefixes its source must never use. */
const RULES = {
  'packages/protocol': { allow: ['zod'], forbidImports: [SCOPE, 'react', '@liveblocks/'] },
  'packages/overlay': {
    allow: [`${SCOPE}protocol`],
    forbidImports: ['react', 'preact', '@liveblocks/', 'zod', `${SCOPE}review`, `${SCOPE}site`],
  },
  'apps/site': { allow: null, forbidImports: [SCOPE, '@liveblocks/'] },
  'apps/review': { allow: null, forbidImports: [`${SCOPE}site`] },
};

const IMPORT =
  /\b(?:import|export)\s[^'"]*?\sfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
const SKIP = new Set(['node_modules', 'dist', '.next', '.vercel', 'coverage']);

function* sources(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name))
      yield path;
  }
}

export function checkDeps(root = process.cwd()) {
  const problems = [];
  for (const [pkg, rule] of Object.entries(RULES)) {
    const dir = join(root, pkg);
    const manifest = join(dir, 'package.json');
    if (!existsSync(manifest)) continue; // not created yet
    const { dependencies = {} } = JSON.parse(readFileSync(manifest, 'utf8'));
    if (rule.allow) {
      for (const dep of Object.keys(dependencies)) {
        if (!rule.allow.includes(dep)) {
          problems.push(
            `${pkg}/package.json depends on ${dep}; allowed: ${rule.allow.join(', ') || 'nothing'}`,
          );
        }
      }
    }
    for (const file of sources(join(dir, 'src'))) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(IMPORT)) {
        const spec = m[1] ?? m[2] ?? m[3] ?? m[4];
        const hit = rule.forbidImports.find((p) => spec === p || spec.startsWith(p));
        if (hit)
          problems.push(
            `${relative(root, file)} imports ${spec} (${pkg} must not depend on ${hit})`,
          );
      }
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = checkDeps();
  if (problems.length > 0) {
    console.error(
      `Dependency boundary crossed (ADR-002: protocol ← overlay ← review; the site stands alone):\n  ${problems.join('\n  ')}`,
    );
    process.exit(1);
  }
  console.log('Dependency boundaries: protocol ← overlay ← review, site standalone');
}
