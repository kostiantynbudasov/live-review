#!/usr/bin/env node
/**
 * A `setInterval` that nothing stops keeps polling after the component, room or page it served is
 * gone (the M4 thread-index poll ran without a stop condition; REGULATION rule 5, CHECKS.md).
 *
 *   node scripts/check-intervals.mjs
 *
 * Every source file under apps/ and packages/ that calls `setInterval` must also call
 * `clearInterval`: whoever starts a timer owns stopping it, in the same module. Tests and
 * build output are not checked.
 */
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SOURCES = [
  'apps/*/src/**/*.{ts,tsx}',
  'apps/*/server/**/*.ts',
  'apps/*/api/**/*.ts',
  'packages/*/src/**/*.ts',
];
const IGNORE = ['**/node_modules/**', '**/dist/**', '**/.next/**', '**/*.test.*', '**/*.spec.*'];

export function checkIntervals(root = process.cwd()) {
  const problems = [];
  for (const file of SOURCES.flatMap((g) => globSync(g, { cwd: root, exclude: IGNORE })).sort()) {
    const text = readFileSync(join(root, file), 'utf8');
    if (/\bsetInterval\s*\(/.test(text) && !/\bclearInterval\s*\(/.test(text)) {
      problems.push(`${file}: calls setInterval but never clearInterval`);
    }
  }
  return problems;
}

if (
  process.argv[1] &&
  new URL(import.meta.url).pathname.endsWith(process.argv[1].replace(/^.*\//, ''))
) {
  const problems = checkIntervals();
  if (problems.length > 0) {
    console.error(
      `Timers without a stop (REGULATION rule 5, CHECKS.md):\n  ${problems.join('\n  ')}\n` +
        'Keep the handle and clearInterval it when the work is done or the owner unmounts, in the same module.',
    );
    process.exit(1);
  }
  console.log('Intervals: every setInterval has a clearInterval in its module');
}
