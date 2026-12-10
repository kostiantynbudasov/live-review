import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkIntervals } from './check-intervals.mjs';

function repo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'intervals-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

test('[rule 5] a setInterval without clearInterval in its module fails; a stopped one and a test file pass', () => {
  const dir = repo({
    'apps/review/src/poll.ts': 'const t = setInterval(tick, 500);',
    'apps/review/src/stopped.ts': 'const t = setInterval(tick, 500); clearInterval(t);',
    'apps/review/src/poll.test.ts': 'setInterval(tick, 500);',
    'packages/overlay/src/loop.ts': 'setInterval(() => {}, 1);',
  });
  assert.deepEqual(checkIntervals(dir), [
    'apps/review/src/poll.ts: calls setInterval but never clearInterval',
    'packages/overlay/src/loop.ts: calls setInterval but never clearInterval',
  ]);
});
