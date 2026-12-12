import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { deletionReason, reasonFor } from '../.claude/hooks/one-way-door.mjs';

// The hook's deletion rule (REGULATION rule 4): a single literal path to a
// committed, unmodified file may go; everything git cannot restore, and everything the hook
// cannot read literally, asks. Every form HEAD's hook asked on still asks.

const HOOK = new URL('../.claude/hooks/one-way-door.mjs', import.meta.url).pathname;
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const bash = (command, cwd = root) =>
  reasonFor({ tool_name: 'Bash', tool_input: { command }, cwd });

/** Runs the hook as settings.json does: a child process reading the tool call on stdin. */
function hook(input, projectDir = root) {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason : null;
}

/** A throwaway repository: `kept.txt` committed and clean, `dirty.txt` committed then modified, `new.txt` untracked. */
function tempRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'owd-'));
  const git = (...args) => {
    const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  writeFileSync(join(dir, 'kept.txt'), 'a\n');
  writeFileSync(join(dir, 'dirty.txt'), 'b\n');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  writeFileSync(join(dir, 'dirty.txt'), 'changed\n');
  writeFileSync(join(dir, 'new.txt'), 'untracked\n');
  mkdirSync(join(dir, 'sub'));
  writeFileSync(join(dir, 'sub', 'new.txt'), 'untracked too\n');
  return dir;
}

test('[rule 4] the hook as a child process: committed file passes, modified and untracked files ask', () => {
  const dir = tempRepo();
  const call = (command) => hook({ tool_name: 'Bash', tool_input: { command }, cwd: dir }, dir);
  assert.equal(call('rm kept.txt'), null);
  assert.match(call('rm -f dirty.txt'), /cannot restore/);
  assert.match(call('rm new.txt'), /cannot restore/);
  assert.match(call('rm kept.txt; rm new.txt'), /cannot restore/);
  assert.equal(call('rm nonexistent-file.txt'), null);
  assert.equal(call('pnpm check'), null);
  // A call whose cwd is a subfolder resolves relative paths from there, not from the root.
  const sub = join(dir, 'sub');
  const fromSub = (command) => hook({ tool_name: 'Bash', tool_input: { command }, cwd: sub }, dir);
  assert.match(fromSub('rm new.txt'), /cannot restore/);
  assert.equal(fromSub('rm ../kept.txt'), null);
});

test('[rule 4] every mass-delete form HEAD asked on still asks', () => {
  const forms = [
    'git ls-files --others --exclude-standard | xargs rm',
    'git ls-files --others | xargs rm -f',
    'find apps/review -name "*.ts" -exec rm {} +',
    String.raw`find apps/review/server -type f -exec rm {} \;`,
    'find . -name "*.log" -delete',
    'rm -rf apps/*',
    'rm a\\ b',
    'rm',
  ];
  for (const cmd of forms) assert.ok(bash(cmd), `should ask: ${cmd}`);
  // Spellings of `rm` against an untracked file, in a throwaway repository so the case does not
  // depend on a `.env` existing on this machine (CI has none).
  const dir = tempRepo();
  const call = (command) => hook({ tool_name: 'Bash', tool_input: { command }, cwd: dir }, dir);
  for (const cmd of ['\\rm new.txt', '/bin/rm new.txt', 'rm > /dev/null new.txt']) {
    // A redirect in the argument list reads as a non-literal target; an untracked file as unrestorable.
    assert.match(call(cmd), /cannot restore|not literal/, `should ask: ${cmd}`);
  }
});

test('[rule 4] variables, substitutions, ~, cd and foreign cwd ask', () => {
  assert.match(bash('F=.env; rm $F'), /not literal/);
  assert.match(bash('rm "$(pwd)/.env"'), /not literal/);
  assert.match(bash('rm ~/somefile'), /not literal|outside/);
  assert.match(bash('cd apps/review && rm -rf server'), /changing directory/);
  // The foreign-cwd case runs against a throwaway repository above, so it does not depend on
  // which files of this repository happen to be committed.
  assert.match(bash('rm /etc/hosts'), /outside the project/);
  assert.equal(deletionReason('echo nothing to delete', root), null);
  assert.equal(deletionReason('pnpm remove terser', root), null);
});

test('[rule 4] the other one-way doors still ask, ordinary commands pass', () => {
  for (const cmd of [
    'git commit -m x',
    'git push',
    'npx prismic push',
    'vercel deploy',
    'pnpm publish',
    'shred file',
  ]) {
    assert.ok(bash(cmd), cmd);
  }
  assert.equal(bash('pnpm check'), null);
  assert.equal(bash('git status'), null);
});

test('[rule 4] git global options before the subcommand do not hide a one-way door', () => {
  for (const cmd of [
    'git -C . commit -m x',
    'git --no-pager push',
    'git -c user.name=x commit -m x',
    'git -C /tmp/repo --no-pager tag v1',
    'git -C . reset --hard HEAD',
    'git --git-dir .git tag v1',
    'git -C "my dir" commit -m x',
    `git -c 'user.name=A B' commit -m x`,
    'git -C . clean -fd',
    // Forms the hook at HEAD already caught: a rewrite must not lose them.
    "bash -c 'git commit'",
    'sh -c "git push"',
    'echo `git tag`',
    'sh -c "git clean"',
    "bash -c 'git restore'",
    'git push>log',
  ]) {
    assert.ok(bash(cmd), cmd);
  }
  for (const cmd of [
    'git -C . status',
    'git --no-pager log --grep commit',
    'git -c commit.gpgsign=false log -1',
    'git -c push.default=simple status',
    'git stash push -m wip',
  ]) {
    assert.equal(bash(cmd), null, cmd);
  }
});

test('[rule 4] a long run of git options is decided in linear time (the hook has 10 s)', () => {
  // Every option form the pattern accepts, repeated: one ambiguous form is enough to go exponential.
  for (const token of ['--x', '-C', '-c', '--git-dir', '-c "a"', "-c 'a'", '--a="b"']) {
    const options = Array.from({ length: 40 }, () => token).join(' ');
    const started = performance.now();
    bash(`git ${options} status`);
    assert.ok(bash(`git ${options} status && git commit -m x`), token);
    const ms = performance.now() - started;
    assert.ok(ms < 100, `${token}: took ${Math.round(ms)} ms`);
  }
  // `git` as an option value must not restart the search at every occurrence (quadratic).
  const values = Array.from({ length: 16000 }, () => '-c git').join(' ');
  const started = performance.now();
  assert.equal(bash(`git ${values} status`), null);
  assert.ok(performance.now() - started < 100, '-c git ×16000');
  assert.ok(bash('git -c git commit -m x'));
  assert.ok(bash('git -C git push'));
});

test('[rule 4] guarded files and acting MCP tools ask', () => {
  assert.ok(reasonFor({ tool_name: 'Edit', tool_input: { file_path: '.env' } }));
  assert.ok(reasonFor({ tool_name: 'Write', tool_input: { file_path: '.claude/settings.json' } }));
  assert.equal(reasonFor({ tool_name: 'Edit', tool_input: { file_path: 'README.md' } }), null);
  assert.ok(reasonFor({ tool_name: 'mcp__gmail__send_message', tool_input: {} }));
});
