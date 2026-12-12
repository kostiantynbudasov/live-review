import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkEvidence } from './check-run-evidence.mjs';

function run(evidence, files = []) {
  const dir = mkdtempSync(join(tmpdir(), 'run-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'evidence.md'), evidence);
  for (const file of files) writeFileSync(join(dir, file), 'x');
  return checkEvidence(dir, dir);
}

const table = (cell) =>
  `# Evidence\n\n## Criteria\n\n| # | Criterion | Evidence |\n| - | - | - |\n| 1 | x | ${cell} |\n`;

test('[rule 5] accepts a test seen failing on an assertion, citing logs that exist', () => {
  assert.deepEqual(
    run(
      table(
        '**Test** `a.test.ts`. Red: `AssertionError: expected 0 to be 3`. Green ✓ (`green.log`)',
      ),
      ['green.log'],
    ),
    [],
  );
});

test('[rule 5] rejects a cited log that is not in the run directory', () => {
  const problems = run(table('Test. Red: expected 0 to be 3. Numbers from `r2-size.log`.'));
  assert.match(problems.join('\n'), /cites `r2-size\.log`/);
});

test('[rule 5] rejects a red that is only a missing module', () => {
  const problems = run(table('Test. Red: Failed to resolve import "./anchor". Green ✓'));
  assert.match(problems.join('\n'), /not an assertion failing/);
});

test('[rule 5] rejects a test-proven criterion with no red at all', () => {
  assert.match(run(table('Test `a.test.ts` passes.')).join('\n'), /shows no "Red:" run/);
});

test('[rule 5] does not ask QA- or measurement-proven criteria for a red', () => {
  assert.deepEqual(run(table('**Measurement:** `pnpm size`; **Needs user-tester:** scenario')), []);
});
