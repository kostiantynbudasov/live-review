# ADR-001: Changes go through an agent pipeline with a human at the one-way doors

- Status: Accepted

## Context

Live Review is built mostly by coding agents, in small runs. An agent that writes a change, tests it and declares it done produces work nobody can trust: "all tests pass" says nothing about whether the feature does what was asked, and an agent that grades its own change is anchored by its own reasoning. Some actions also cannot be walked back (a commit, a deploy, a pushed Prismic model, a loosened origin check), and those must not depend on an agent's judgement.

## Decision

Every behaviour change runs through `/feature-pipeline` (`.claude/skills/feature-pipeline`), under the rules in [`docs/agents/REGULATION.md`](../agents/REGULATION.md):

| Step | Who | What it produces |
| --- | --- | --- |
| Criteria | the user | observable outcomes, confirmed before work starts |
| Build | `builder` agent | the change, plus evidence per criterion: a test seen failing before and passing after, a browser observation, or a measurement |
| Use | `user-tester` agent | a run of both apps in a real browser with two tabs (Anna and Boris): both frames' consoles, the network, state before and after each action |
| Review | `judge` agent, fresh context, read-only | APPROVE, CHANGES or REDESIGN against [`REVIEW_RUBRIC.md`](../agents/REVIEW_RUBRIC.md) |
| Sign-off | a human | every one-way door |

Supporting pieces:

- **One-way doors** are stopped by `.claude/settings.json` and the `one-way-door` hook: commit, push, tag, merge, publish; deleting what git cannot restore; `npx prismic push` / `init`; any `vercel` change; deleting Liveblocks rooms outside the test suite's own; editing `.env`, `.size-limit.json`, `escape-hatches.json` or the guard itself (`.claude/settings*.json`, `.claude/hooks/`). The rest of `.claude/` (agents, skills) is covered by the house rule in `AGENTS.md`, not by the hook. In the code: a breaking protocol change, a loosened origin check or CSP, a new runtime dependency in `overlay` or `protocol`.
- **Corrections become checks.** A mistake an agent made is turned into an automated check with `/make-check` and listed in [`CHECKS.md`](../agents/CHECKS.md). Escape hatches (`.skip`, `.only`, `oxlint-disable`, `@ts-…`) are counted against `escape-hatches.json`.
- **Traceability.** Tests carry the spec section they prove (`[spec 9.6]`, ADR-004), so a requirement's proof is one `grep` away.
- **House rules** live in `AGENTS.md` (tool-neutral), imported by `CLAUDE.md`.

## Alternatives rejected

- **One agent, one pass.** Fast, but its "done" is a belief, not a result.
- **Human review of every diff, no agent roles.** The human becomes the bottleneck for mechanical checks an agent can run, and has no evidence trail to review against.

## Consequences

- A run costs more than a direct edit: three agents and a browser session. Small slices keep it reviewable in one sitting.
- `pnpm check` runs the repository checks and the hook's own tests, so the guard rails are tested like the product.
- Run artifacts (criteria, evidence, QA report, review) are working files in the git-ignored `.runs/<run-id>/`.
