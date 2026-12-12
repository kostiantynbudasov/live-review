---
name: make-check
description: Turn a mistake an agent made (from a run report's Corrections list, a failed review, or a user correction) into an automated check that fails if the mistake ever happens again. Use when the user asks to "make this a check", "never again", or runs /make-check.
---

# Make a check

Implements REGULATION rule 5: turn this into an actual check that fails automatically if it ever happens again.

## Input

One correction: what went wrong, where, and how it was noticed. If any of that is unclear, ask.

## Steps

1. **Name the class of mistake, not the incident.** "The overlay posted `lr:ready` to `*`" generalises to "no `postMessage` call in `packages/*` or `apps/review` has a target origin other than a variable". The check targets the class.
2. **Pick the cheapest layer that catches the whole class:**
   - a type (make the bad state unrepresentable, e.g. a `TargetOrigin` branded string);
   - a repo script in `pnpm check` (`scripts/check-*.mjs`) or an oxlint rule (`no-restricted-imports`, `no-restricted-syntax`);
   - a protocol unit test, then an overlay browser-mode test, then e2e.
     Prefer a structural check over an example-based one when the class is about code shape.
3. **Red first.** Reproduce the mistake on purpose, in a temporary change (revert the fix, or write the bad pattern into a probe file). Run the check and keep the failing output. Then restore and run it green. A check never seen red is not done.
4. **Make the failure message teach.** Say what is wrong and what to do instead, and reference the ADR, SPEC section or rule.
5. **Register it.** Add a row to `docs/agents/CHECKS.md`: date, what went wrong, the check, seen red here. Use a `[spec x.y]` tag in the test name when one fits.
6. **Report:** the red output, the green output, the file names.

## Never

- Weaken, skip or delete an existing test or check to make room.
- Write a test pinned to the incident's exact data, which passes as soon as the data changes.
- Settle for a comment explaining the exception.
- Add an escape hatch, or run `check-escape-hatches.mjs --update` (only a human accepts those).
