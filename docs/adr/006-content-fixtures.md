# ADR-006: Prismic in production, Content API fixtures everywhere else

- Status: Accepted

## Context

The site stands for a customer's Prismic site, so the deployed demo must read a real repository. The test suite and a fresh clone must not: CI should not depend on a SaaS being reachable, and running the project should not require an account. Changing a repository's models (`npx prismic push`, `init`) rewrites the owner's account and is a one-way door.

## Decision

- `apps/site/src/content/index.ts` is the one place pages get content. `CONTENT_SOURCE=fixture` (the default) reads `apps/site/fixtures/<uid>.json`: documents in the Content API shape, with the slice ids and order of SPEC §6.4. `CONTENT_SOURCE=prismic` reads the repository named in `prismic.config.json`, with `fetchLinks` for the shared CTA block.
- Production sets `CONTENT_SOURCE=prismic`. Local runs, CI and preview deployments keep the default.
- The fixtures are the documents to publish: the repository's homepage and `about` were entered from them, so both sources render the same eight homepage slices. A page whose model has not been pushed yet (`/promo`) exists in the fixtures only.
- Models are created only with the Prismic CLI (`customtypes/`, `src/slices/*/model.json` and `prismicio-types.d.ts` are generated, never hand-edited).

## Alternatives rejected

- **Read Prismic everywhere.** Every test run would depend on the network and on the repository's current content; an editor's change could turn CI red.
- **Mock the Prismic client in tests.** A second content path that only tests exercise; fixtures go through the same rendering code as production.

## Consequences

- The demo runs and is tested with no account and no network.
- The live path (publish → webhook → `/api/revalidate` → the site) is exercised only in production; the nightly smoke checks that the deployed site renders its eight slices.
- Pages read `searchParams` for the simulated order (ADR-003), so they render dynamically; with fixtures that costs a file read.
