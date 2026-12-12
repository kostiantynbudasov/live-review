#!/usr/bin/env node
/**
 * REGULATION rules 1 and 5: evidence that cannot be checked is not evidence.
 *
 *   node scripts/check-run-evidence.mjs .runs/<run-id>
 *
 * Checks a run's evidence.md:
 * 1. Every file it cites in backticks (`*.log`, `*.md`, `*.json`, `*.mjs`, `*.png`, `*.txt`)
 *    exists in the run directory or the repository. Numbers copied from a scratch file
 *    nobody can open are not evidence.
 * 2. Every criterion proven by a test shows a red run, and that red is an assertion
 *    failing, not a missing module or a syntax error. A test only ever seen failing to
 *    import has never been seen failing for the right reason.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CITED_FILE = /`([\w./-]+\.(?:log|md|json|mjs|png|txt))`/g;
const NOT_A_REAL_RED =
  /Failed to resolve import|Cannot find module|ERR_MODULE_NOT_FOUND|is not defined|SyntaxError|Transform failed/;

export function checkEvidence(runDir, repoRoot = process.cwd()) {
  const path = join(runDir, 'evidence.md');
  if (!existsSync(path)) return [`${path} is missing`];
  const text = readFileSync(path, 'utf8');
  const problems = [];

  // A bare name like `SPEC.md` may refer to the documentation folders.
  const places = [
    runDir,
    repoRoot,
    ...['docs', 'docs/agents', 'docs/adr'].map((d) => join(repoRoot, d)),
  ];
  const cited = new Set([...text.matchAll(CITED_FILE)].map((m) => m[1]));
  for (const file of cited) {
    if (!places.some((dir) => existsSync(join(dir, file)))) {
      problems.push(`cites \`${file}\`, which is not in ${runDir} or the repository`);
    }
  }

  const criteria = text.split(/^## /m).find((section) => section.startsWith('Criteria'));
  if (!criteria) {
    problems.push('has no "## Criteria" table');
  } else {
    for (const row of criteria.split('\n').filter((line) => /^\|\s*\d+\s*\|/.test(line))) {
      const id = row.match(/^\|\s*(\d+)/)[1];
      if (!/\btests?\b/i.test(row)) continue; // proven by QA or a measurement
      const reds = [...row.matchAll(/Red:\s*([^<|]*)/gi)].map((m) => m[1]);
      if (reds.length === 0) {
        problems.push(`criterion ${id} is proven by a test but shows no "Red:" run`);
      }
      for (const red of reds) {
        if (NOT_A_REAL_RED.test(red)) {
          problems.push(
            `criterion ${id}: red is "${red.trim().slice(0, 60)}", which is not an assertion failing; stub the module and show the assertion fail`,
          );
        }
      }
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const runDir = process.argv[2];
  if (!runDir) {
    console.error('usage: node scripts/check-run-evidence.mjs .runs/<run-id>');
    process.exit(2);
  }
  const problems = checkEvidence(runDir);
  if (problems.length > 0) {
    console.error(
      `Evidence in ${runDir} does not hold (REGULATION rule 1):\n  ${problems.join('\n  ')}`,
    );
    process.exit(1);
  }
  console.log(`Evidence in ${runDir}: every citation exists and every test was seen red`);
}
