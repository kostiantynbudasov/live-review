# How agents change this code

Binding for every agent and every session in this repository. A rule beats a request that conflicts with it: the agent stops and asks instead.

Run pipeline: `/feature-pipeline` (`.claude/skills/feature-pipeline`). Run artifacts: `.runs/<run-id>/` (git-ignored working files). The reasoning is in ADR-001.

## The five rules

### 1. Done means proven

A task is done when **each acceptance criterion the user set** has evidence, not when the agent believes it works.

- The user writes the criteria: observable outcomes ("after Move up, the pin's box is inside the Mixed cards box in both tabs"), not activities ("implement reorder"). An agent may draft them, but work starts only once the user confirms them (`criteria.md`).
- Evidence for each criterion is one of: a test that asserts it, run and shown **failing before the change and passing after**; a user-tester observation with before/after state; or a measurement (a size-limit figure, a per-frame time from the HUD).
- "All tests pass", "lint is clean", "the GIF looks right" and "looks done" are not evidence for any criterion.
- Enforced by: `builder` writes `evidence.md` with one row per criterion; `scripts/check-run-evidence.mjs` checks it; the pipeline refuses to finish with an unproven row.

### 2. Use it like a real person

Tests prove code paths, but only a person-like run proves the feature. A separate `user-tester` agent starts both apps locally, drives them in a browser, and reports:

- the console of **both** frames (review app and the site inside the iframe), errors and warnings, and failed network requests;
- each action taken, in which tab (Anna or Boris) and at which device width;
- the state before and after the action, as text read from the page, the sidebar and the debug HUD, plus screenshots.

[`FEATURE_MAP.md`](FEATURE_MAP.md) describes every screen, region and control from the user's side, with its build status. An instruction like "check the orphan section" is resolved against it. If the map has no such element, or marks it as planned, the tester reports that rather than guessing. A change to user-visible behaviour updates the map in the same run.

### 3. The builder never grades

Whoever wrote the change does not review it. The `judge` agent runs in a fresh context with read-only tools.

- It gets the criteria, the diff, the evidence files and [`REVIEW_RUBRIC.md`](REVIEW_RUBRIC.md). It does not get the builder's reasoning, so it is not anchored by it.
- It gives a verdict, **APPROVE / CHANGES / REDESIGN**, with findings that say what is wrong, why, and what would fix it.
- After 2 rounds of builder → judge without APPROVE, the run stops and a human decides.

### 4. Guard the one-way doors

A two-way door can be walked back; a one-way door cannot. One-way doors always wait for a human, however small they look.

| Kind                | One-way doors in this project                                                                                                                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Agent actions       | commit, push, tag, merge, publish; deleting a file git cannot restore (untracked, or tracked with uncommitted changes), or deleting by pattern; `npx prismic push` / `init` (rewrites the owner's Prismic models); any `vercel` deploy, env or project change; deleting Liveblocks rooms other than the test suite's own; editing `.env`; spending money or using real credentials. Deleting a committed, unmodified file during a refactor is a two-way door (`git checkout -- <path>` brings it back): the hook lets it through. |
| Changes in the code | a breaking change to a `packages/protocol` message (field changed or removed, `PROTOCOL` bump); raising the overlay budget in `.size-limit.json`; loosening an origin check, an allow-list or a CSP header; anything that lets the overlay make a network request or read a secret; a new runtime dependency in `overlay` or `protocol`. |

- Agent actions are stopped by `.claude/settings.json` (`ask` rules plus the `one-way-door` hook). An agent never works around a prompt.
- Code changes are flagged by the judge and listed under **Human sign-off** in the run report.

### 5. Every correction becomes a check

When an agent got something wrong (a failing test, a judge finding, a user correction), the run report lists it under **Corrections**. Each entry gives what happened, where, and why it was not caught earlier.

- A later session turns an entry into an automated check with `/make-check`. The check fails if the mistake comes back.
- The check must have been seen **red** on the bad version and green on the fixed one, and it goes into [`CHECKS.md`](CHECKS.md).
- Never instead:
  - weakening or deleting a test;
  - a one-off test pinned to this incident's data;
  - an inline comment explaining why this spot is an exception.
- Escape hatches (`.skip`, `.only`, `.todo`, `.fixme`, `eslint-disable`, `oxlint-disable`, `@ts-…`) are counted by `pnpm check` (`scripts/check-escape-hatches.mjs`). A new one fails until a human accepts it in `escape-hatches.json`.

## Additions

6. **Small slices.** One run is one vertical slice that a person can review in one sitting. A larger task is split before it starts.
7. **Trust nothing self-reported.** The orchestrator re-runs `pnpm verify` itself before writing the final report. A sub-agent's "passed" is a claim, not a result.
8. **Decisions in writing.** A choice with trade-offs gets an ADR in the same run, and the judge checks it exists. When the decision or a known limit matters to a reader of the repository, the README's "Decisions" or "Known limits" list gets its line too.
9. **The spec stays true.** A run that changes behaviour described in `SPEC.md` rewrites the section it changes in the same run, so the spec and the code never disagree silently. The spec describes the system as it is; the reasoning behind a change belongs in an ADR.
