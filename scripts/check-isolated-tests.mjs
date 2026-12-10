#!/usr/bin/env node
/**
 * The scripts' own tests must not depend on the state of this working tree: the one-way-door hook
 * test passed locally because `.env` existed and `apps/review/server` was untracked, and failed in
 * CI, which has neither (fixed in 4dbf80a; REGULATION rule 5, CHECKS.md).
 *
 *   node scripts/check-isolated-tests.mjs
 *
 * Copies the tracked files, as they are in the working tree, into a temporary folder: no untracked
 * files, no git-ignored `.env`, no `.git`, no `node_modules`. Then runs `node --test
 * "scripts/*.test.mjs"` there with CLAUDE_PROJECT_DIR unset. What fails in that folder would have
 * failed in CI.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const root = process.cwd();
const ls = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
if (ls.status !== 0) {
  console.error(`git ls-files failed: ${ls.stderr}`);
  process.exit(1);
}
const copy = mkdtempSync(join(tmpdir(), 'isolated-'));
for (const file of ls.stdout.split('\0').filter(Boolean)) {
  mkdirSync(join(copy, dirname(file)), { recursive: true });
  try {
    cpSync(join(root, file), join(copy, file));
  } catch {
    // tracked but deleted in the working tree: CI would not have it either
  }
}
const env = { ...process.env };
delete env.CLAUDE_PROJECT_DIR;
const run = spawnSync(process.execPath, ['--test', 'scripts/*.test.mjs'], {
  cwd: copy,
  env,
  encoding: 'utf8',
});
rmSync(copy, { recursive: true, force: true });
if (run.status !== 0) {
  console.error(run.stdout, run.stderr);
  console.error(
    'The scripts tests fail in a copy of the tracked files only (REGULATION rule 5, CHECKS.md): ' +
      'a test depends on an untracked or git-ignored file, or on CLAUDE_PROJECT_DIR. ' +
      'Build the state the test needs in a temporary folder instead of reading this repository.',
  );
  process.exit(1);
}
console.log('Isolated tests: scripts/*.test.mjs pass on the tracked files alone');
