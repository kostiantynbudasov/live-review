# Live Review — house rules for agents

Slice-anchored comments and live presence on a Prismic/Next.js site, framed by a cross-origin review app. pnpm monorepo: `apps/site` (Next.js, stands for a customer's site), `apps/review` (React + Vite, the only Liveblocks client), `packages/protocol` (zod/mini messages, anchor math), `packages/overlay` (vanilla DOM, runs inside the site's iframe). The spec is [`SPEC.md`](SPEC.md). Decisions with trade-offs live in `docs/adr/`.

Read [`docs/agents/REGULATION.md`](docs/agents/REGULATION.md) first; it is binding. Feature work goes through `/feature-pipeline`.

**Status:** built, tested and deployed at https://live-review-demo.vercel.app. Known limits are listed in the README. All the commands below exist.

## Commands

| Goal               | Command                                                                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Everything CI runs | `pnpm verify` (plus the nightly `pnpm smoke` against production) = `pnpm check && pnpm size && pnpm e2e && pnpm e2e:build` (needs Playwright Chromium; specs tagged `@realtime` also need `LIVEBLOCKS_SECRET_KEY` in `.env`, else skip) |
| Production builds  | `pnpm e2e:build`: the key-free specs against `next build` + `next start` and `vite build` with `api/` run as Vercel runs it (`scripts/serve-review-build.mjs`), on ports 3100/4173 beside `pnpm dev`. `@build` specs run only here, `@dev` specs (dev-only hooks) never here (SPEC §13.4) |
| Production smoke   | `pnpm smoke` (`playwright.smoke.config.ts`, `tests/smoke/`): read-only check of https://live-review-demo.vercel.app, no servers, no secrets, no comments; nightly workflow `.github/workflows/smoke.yml` (SPEC §14.3) |
| Fast loop          | `pnpm check` (typecheck, `oxlint --deny-warnings`, `oxfmt --check`, Vitest, the `scripts/check-*.mjs` checks from `docs/agents/CHECKS.md`), `pnpm --filter <pkg> test`           |
| Run locally        | `pnpm dev`: site http://localhost:3000, review http://127.0.0.1:5173. Without a key the room runs in local mode; `cp .env.example .env` and paste `LIVEBLOCKS_SECRET_KEY` for presence and shared comments (SPEC §11.7) |
| Overlay budget     | `pnpm size` (`.size-limit.json`: `apps/review/dist/overlay/v1.js` ≤ 15 KB gzip)                                                                                   |

Open the review app on `127.0.0.1`, never `localhost`: the review app and the previewed site must be different *sites*, not only different ports (SPEC §5.3).

## Where things are

[`docs/agents/FEATURE_MAP.md`](docs/agents/FEATURE_MAP.md): every screen and control, from the user's side, with its build status. [`SPEC.md`](SPEC.md): requirements by section. `docs/adr/`: decisions. `.runs/<run-id>/`: pipeline artifacts (git-ignored).

## Architecture: rules, not a slogan

1. **Dependencies point one way: `protocol ← overlay ← review`.** `protocol` depends on `zod/mini` only. `overlay` depends on `protocol` only: no framework, no Liveblocks, no network, no secrets. `apps/site` imports nothing from `packages/*`: it stands for a customer's site and only loads `/overlay/v1.js` by URL. Enforced by `scripts/check-deps.mjs` in `pnpm check` (ADR-002).
2. **One validation point per direction.** Every message that crosses the frame goes through `parseFromParent` / `parseFromOverlay` from `packages/protocol`. Nothing reads `event.data` directly. `event.origin` and `event.source` are checked before parsing, and nothing is ever posted to `"*"` (SPEC §8.1).
3. **Anchor math is pure and shared.** `packages/protocol/src/anchor.ts` creates, resolves and classifies anchors; the overlay and the review app both call it. No geometry arithmetic anywhere else.
4. **Logic lives in plain modules; components stay thin.** Review-app state machines (handshake and its 6 s timeout, blocked/unsupported states, orphan classification, pin and peer lists) are plain TypeScript with Node or jsdom tests. In the overlay, measuring and drawing are separate modules: a frame reads first, then writes `transform`/`opacity` only, and never writes layout to the site (SPEC §9.3).
5. **The overlay bundle is a budget: 15 KB gzip.** A new runtime dependency in `packages/overlay` or `packages/protocol` needs an ADR. Raising `.size-limit.json` is a one-way door.

An extra layer, abstraction or pattern needs a reason a reviewer can check. Over-engineering fails review as readily as a shortcut.

## Conventions that tests and lint enforce

- Tests carry the spec section they prove: `it('[spec 9.6] fixed under a transform ancestor is classified as flow')`. New behaviour gets a line in `SPEC.md` first, in the section it belongs to.
- Tests assert what a user would see: a pin box inside a slice box, text in the sidebar, the HUD counter. Unit tests exist only for edge cases e2e cannot reach.
- Anything that measures layout (`getBoundingClientRect`, `getClientRects`, `getComputedStyle`) is tested in a real browser (Vitest browser mode or Playwright), never in jsdom, which returns zero rects (ADR-004).
- Prismic models change through the CLI (`npx prismic …`, as the Prismic skill says), never by hand-editing `customtypes/` or `model.json`. `npx prismic push` is a one-way door.
- Secrets: only `LIVEBLOCKS_SECRET_KEY`, `CRON_SECRET` and `PRISMIC_WEBHOOK_SECRET`. The first two are read only in `apps/review/server/` and `apps/review/api/`, plus `playwright.config.ts` and `tests/e2e/` for the `@realtime` gate and the test suite's own room cleanup; `PRISMIC_WEBHOOK_SECRET` is read only in `apps/site/src/app/api/revalidate/route.ts` (SPEC §13.3, §7.8). Nothing under `packages/*` reads a secret, and nothing else in `apps/site` does.
- Keyboard: `C` toggles comment mode and `Esc` clears, except while focus is in an editable element (input, textarea, contenteditable). Visible strings are English; there is no i18n layer (SPEC non-goal).
- `expect.requireAssertions` is on in every Vitest config. E2E specs that create Liveblocks comments are tagged `@realtime` and create at most 3 comments per run (SPEC §13.3).

## Never without a human (one-way doors)

Commit, push, tag, merge or publish. Delete a file git cannot restore (untracked, or with uncommitted changes) or delete by pattern; a committed, unmodified file may be deleted during a refactor. `npx prismic push` or `npx prismic init` (rewrites the owner's repository models). Any `vercel` deploy, env or project change. Deleting Liveblocks rooms outside the test suite's own rooms. Editing `.env`, `.size-limit.json`, `escape-hatches.json` or `.claude/`. A breaking change to `packages/protocol` messages (a protocol major bump). Spending money or using real credentials. Weakening, skipping or deleting a test, or adding an escape hatch. The hooks in `.claude/settings.json` stop these actions; if one stops you, report it. Never work around it.
