import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkDocsPaths } from './check-docs-paths.mjs';

/** A throwaway repository with one package, one source file and the Markdown given. */
function repo(markdown) {
  const dir = mkdtempSync(join(tmpdir(), 'docs-'));
  mkdirSync(join(dir, 'apps/app/server'), { recursive: true });
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'package.json'), '{"devDependencies":{"zod":"4"}}');
  writeFileSync(join(dir, 'apps/app/package.json'), '{"dependencies":{"@liveblocks/node":"3"}}');
  writeFileSync(join(dir, 'apps/app/server/auth.ts'), '');
  writeFileSync(join(dir, 'docs/PLAN.md'), markdown);
  writeFileSync(join(dir, 'SPEC.md'), 'see `nowhere/in/spec.ts`');
  return dir;
}

test('[rule 5] accepts paths that exist from the root, the package or by bare name, and ignores URLs, packages and SPEC', () => {
  const problems = checkDocsPaths(
    repo(
      [
        '`apps/app/server/auth.ts`, `server/auth.ts`, `auth.ts`, `apps/*/server/*.ts`, [plan](PLAN.md), [auth](../apps/app/server/auth.ts)',
        '`zod/mini`, `@liveblocks/node`, `/api/analytics`, [`owner/repo`](https://github.com/owner/repo), `.runs/<run-id>/`, `evidence.md`',
        '`scripts/record-gif.ts` is planned',
      ].join('\n'),
    ),
  );
  assert.deepEqual(problems, []);
});

test('[rule 5] rejects a path, a bare name, a glob and a link target that do not exist', () => {
  const problems = checkDocsPaths(
    repo(
      '`apps/app/server/gone.ts`, `gone.spec.ts`, `apps/*/nothing/*.ts`, [x](../docs/MISSING.md)',
    ),
  );
  assert.deepEqual(
    problems.map((p) => p.replace(/^docs\/PLAN\.md:1: /, '')),
    [
      '`apps/app/server/gone.ts` does not exist',
      '`gone.spec.ts` does not exist',
      '`apps/*/nothing/*.ts` does not exist',
      '`../docs/MISSING.md` does not exist',
    ],
  );
});

test('[rule 5] accepts a git-ignored build output that a clean checkout does not have yet', () => {
  const dir = repo('`apps/app/dist/overlay/v1.js` is the bundle; `apps/app/src/gone.ts` is not');
  writeFileSync(join(dir, '.gitignore'), 'dist\n');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  assert.deepEqual(checkDocsPaths(dir), ['docs/PLAN.md:1: `apps/app/src/gone.ts` does not exist']);
});
