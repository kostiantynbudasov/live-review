# ADR-002: Dependency boundaries and the overlay budget as rules

- Status: Accepted

## Context

The design rests on three claims: the site is a customer's site that knows nothing about the review tool except a script URL; the overlay inside that site is small, has no network access and no secrets; the protocol is the one seam both sides agree on. A diagram does not make these claims checkable. A pnpm workspace hoists packages, so `packages/overlay` could import React or `@liveblocks/client` without its `package.json` saying so, and the bundle would still build.

## Decision

Four rules, each with a check:

1. `packages/protocol` depends on `zod` only. `packages/overlay` depends on `@live-review/protocol` only. `apps/site` imports nothing from `@live-review/*` or `@liveblocks/*`. `apps/review` may use everything except `apps/site`. Checked on `package.json` **and** on source imports by `scripts/check-deps.mjs` in `pnpm check`.
2. Every message crossing the frame is parsed by `parseFromParent` / `parseFromOverlay`; no other code reads `event.data`. Checked by review (rubric area 2).
3. Anchor creation, resolution and orphan classification live in `packages/protocol/src/anchor.ts` and nowhere else. Checked by review.
4. `/overlay/v1.js` ≤ 15 KB gzip (`.size-limit.json`, `pnpm size` in CI). Raising the limit is a one-way door (the hook asks), and a new runtime dependency in `overlay` or `protocol` needs an ADR.

## Consequences

- The site cannot share types with the protocol package. The two things it needs, the `live-review:demo-order` event payload and the allow-list, are declared locally in `apps/site/src/review/`. That duplication is the price of a standalone site, and it is small.
- The overlay cannot import `zod` directly; it gets schemas through the protocol package, which keeps one validation point.
- The budget is a constraint on design, not a number to raise by habit: schemas are split per direction so the overlay bundles only what it parses.
