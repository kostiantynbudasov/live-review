#!/usr/bin/env node
/**
 * REGULATION rule 4: one-way doors wait for a human.
 *
 * A PreToolUse hook. It reads the tool call from stdin and, when the call looks
 * irreversible, answers "ask", so a person must approve it in the permission prompt.
 * Everything else passes through silently.
 *
 * `scripts/one-way-door.test.mjs` imports `reasonFor` and `deletionReason` and also runs this
 * file as a child process, the way `.claude/settings.json` runs it.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

/**
 * `git` plus any global options before the subcommand: `git -C . commit`, `git --no-pager push`,
 * `git -C "my dir" commit`, `git --git-dir x tag`. Only the options that take a separate value may
 * swallow the next word, so `git --no-pager log --grep commit` stays a read. Every token has
 * exactly one parse (the value forms and the option branches are disjoint), so a long run of
 * options fails in linear time, not exponential: the hook has 10 s.
 */
const VALUE = String.raw`(?:"[^"]*"|'[^']*'|[^\s"']\S*)`;
const SEP = String.raw`(?:-[Cc]|--(?:git-dir|work-tree|namespace|config-env|attr-source))`;
// A `git` that is itself the value of `-c`/`-C` starts no command; without the lookbehind every
// such value restarts the search and a crafted `-c git -c git …` line turns quadratic.
const GIT = String.raw`(?<!${SEP}\s+)\bgit(?:\s+(?:${SEP}\s+${VALUE}|(?!${SEP}\s)--?\w[\w-]*(?:=${VALUE})?))*\s+`;
/**
 * The subcommand ends where no word character, dot or dash follows: `commit.gpgsign=false` is a
 * config key, while a quote, backtick or redirect after it (`bash -c 'git commit'`) still counts.
 */
const END = String.raw`(?![\w.-])`;

/** Shell commands, matched anywhere in the command line (pipes and `&&` chains included). */
const COMMANDS = [
  [
    new RegExp(`${GIT}(commit|push|tag|merge|rebase|cherry-pick|revert)${END}`),
    'changes git history',
  ],
  [
    new RegExp(
      `${GIT}(reset\\s+--hard|clean${END}|checkout\\s+--|restore${END}|stash\\s+(drop|clear)|branch\\s+-D)`,
    ),
    'discards work in git',
  ],
  [/\bgh\s+(pr\s+(merge|create|close)|release|repo\s+(delete|create))\b/, 'acts on GitHub'],
  // `rm` and friends are checked by `deletionReason` below: a committed, unmodified file is a
  // two-way door (git restores it); anything else still asks.
  [/\bshred\s/, 'destroys file contents'],
  [/\bfind\b.*\s-delete\b/, 'deletes files'],
  [/\bprismic(@[\w.-]+)?\s+(push|init)\b/, "rewrites the owner's Prismic repository models"],
  [
    /\bvercel(@[\w.-]+)?\s+(deploy|--prod|env|rm|remove|project|link|domains|alias|promote|rollback|redeploy)\b|\bvercel(@[\w.-]+)?\s*$/,
    'deploys or changes the Vercel projects',
  ],
  [/\bdeleteRoom\b|liveblocks\.io\/v2\/rooms\b.*(-X\s*DELETE|DELETE)/, 'deletes Liveblocks rooms'],
  [/\b(npm|pnpm|yarn)\s+publish\b/, 'publishes a package'],
  [
    /\bcurl\b.*(-X\s*(POST|PUT|PATCH|DELETE)|--data|-d\s)(?!.*\b(localhost|127\.0\.0\.1)\b)/,
    'sends data to a remote service',
  ],
  [
    /check-escape-hatches\.mjs\s+--update/,
    'accepts new escape hatches into the baseline (REGULATION rule 5)',
  ],
];

/**
 * Deleting a file is a one-way door only when git cannot bring it back: an untracked file, a
 * tracked file with uncommitted changes, or a directory holding either. A committed, unmodified
 * file is restored with `git checkout -- <path>`, so removing it during a refactor is a two-way
 * door (REGULATION rule 4). Everything the hook cannot read as a literal
 * path (variables, globs, `~`, escapes, targets chosen by `xargs` or `find -exec`, a `cd` earlier
 * in the command) asks, as HEAD's rule did.
 */
export function deletionReason(command, cwd = root) {
  // `\rm`, `/bin/rm`, `xargs rm` and `find -exec rm` count as rm too.
  const occurrences = [...command.matchAll(/(^|[\s;&|(\\/])(rm|rmdir|unlink)\b([^;&|]*)/g)];
  if (occurrences.length === 0) return null;
  // A working-directory change before a deletion makes the literal path untrustworthy.
  if (/(^|[\s;&|(])(cd|pushd)\b/.test(command)) return 'deletes files after changing directory';
  // The real targets arrive on stdin or from find: the hook cannot see them.
  if (/\bxargs\b[^;&|]*\b(rm|rmdir|unlink)\b|-exec(dir)?\s+(\/\S*\/)?(rm|rmdir|unlink)\b/.test(command)) {
    return 'deletes files chosen by another command (xargs or find -exec)';
  }
  for (const m of occurrences) {
    const targets = m[3]
      .split(/\s+/)
      .filter((t) => t && !t.startsWith('-'))
      .map((t) => t.replace(/^['"]|['"]$/g, ''));
    if (targets.length === 0) return 'deletes files';
    for (const target of targets) {
      if (/[*?[]/.test(target)) return `deletes files by pattern (${target})`;
      // Variables, substitutions, escapes and redirects cannot be resolved here.
      if (/[$`~\\{}<>]/.test(target)) return `deletes a path that is not literal (${target})`;
      const abs = isAbsolute(target) ? target : resolve(cwd, target);
      const rel = relative(root, abs);
      if (rel.startsWith('..') || isAbsolute(rel)) return `deletes a file outside the project (${target})`;
      if (!existsSync(abs)) continue; // nothing to lose
      if (!isRecoverable(rel)) return `deletes ${target}, which git cannot restore (untracked or modified)`;
    }
  }
  return null;
}

function isRecoverable(rel) {
  const git = (args) =>
    spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 5000 });
  const tracked = git(['ls-files', '--', rel]);
  if (tracked.status !== 0 || tracked.stdout.trim() === '') return false;
  // Any modification or untracked file under the path means something is not in git yet.
  const status = git(['status', '--porcelain', '--untracked-files=all', '--', rel]);
  return status.status === 0 && status.stdout.trim() === '';
}

/** Files whose change needs a human: secrets, budgets, the guard rails themselves. */
function guardedFile(path) {
  const rel = relative(root, isAbsolute(path) ? path : resolve(root, path));
  if (rel === '.env' || /^apps\/[^/]+\/\.env$/.test(rel)) return 'changes secrets in .env';
  if (rel === '.size-limit.json' && existsSync(resolve(root, rel))) {
    return 'changes the overlay bundle budget (a one-way door for the 15 KB claim)';
  }
  if (rel === 'escape-hatches.json') return 'changes the escape-hatch baseline (REGULATION rule 5)';
  if (/^\.claude\/(settings[^/]*\.json|hooks\/)/.test(rel)) return 'changes the agent guard rails';
  if (rel === 'docs/agents/REGULATION.md') return 'changes the agent regulation';
  return null;
}

/** MCP tools that send, publish or delete something outside this machine. */
const MCP_ACTION =
  /^mcp__.+__(send|forward|reply|publish|post|delete|trash|remove|merge|pay|transfer|create_draft)/i;

export function reasonFor(input) {
  const { tool_name: tool, tool_input: args = {} } = input;
  if (tool === 'Bash' && typeof args.command === 'string') {
    for (const [pattern, why] of COMMANDS) if (pattern.test(args.command)) return why;
    const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : root;
    const deletion = deletionReason(args.command, cwd);
    if (deletion) return deletion;
  }
  if (['Write', 'Edit', 'NotebookEdit'].includes(tool) && typeof args.file_path === 'string') {
    return guardedFile(args.file_path);
  }
  if (typeof tool === 'string' && MCP_ACTION.test(tool)) return 'acts outside this machine';
  return null;
}

// Run as the hook only when executed directly. Compared through realpath + URL encoding, so
// spaces, non-ASCII paths and symlinks still match; a mismatch would otherwise fail open.
function isEntry() {
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isEntry()) {
  let raw = '';
  try {
    raw = readFileSync(0, 'utf8');
  } catch {
    process.exit(0);
  }
  const input = JSON.parse(raw || '{}');
  const why = reasonFor(input);
  if (why) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'ask',
          permissionDecisionReason: `One-way door: this ${why}. A human must approve it (docs/agents/REGULATION.md, rule 4).`,
        },
      }),
    );
  }
}
