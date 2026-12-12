# ADR-004: Testing strategy

- Status: Accepted

## Context

Most of the risk is in a few places: the cross-origin seam (origin checks, parsing, handshake races), geometry that only a real layout engine can exercise, the review app's own state logic, and two users seeing consistent state. The pipeline (ADR-001) needs tests that are traceable to the spec and that can be seen red.

## Decision

**A pyramid by cost, with every test tagged with the spec section it proves.**

| Layer | Tool | Runs against | What it owns |
| --- | --- | --- | --- |
| Protocol unit | Vitest, Node | Fixtures | Schemas accept/reject, unknown types ignored, metadata round-trip, `resolve()` states, hit-test priority, clamping (SPEC §13.1) |
| Review logic | Vitest, jsdom | Plain modules, a fake `postMessage` pair | Handshake state machine and 6 s timeout, protocol version gate, orphan/hidden/pending classification, pin and peer list derivation, connection-state mapping |
| Overlay geometry | Vitest browser mode, Playwright provider, Chromium | Harness fixtures in `tests/fixtures/harness/` | Detection order, `Range` across parents, positioning classification, animation loop start/stop, scale (SPEC §9) |
| End-to-end | Playwright, Chromium | Both dev servers, cross-site | The specs in SPEC §13.2; two contexts for anything real-time |
| Repository checks | `node --test scripts/`, `scripts/check-*.mjs` in `pnpm check` | Source files, run artifacts | Dependency boundaries, escape hatches, run evidence (`CHECKS.md`) |
| Production builds | Playwright (`pnpm e2e:build`) | `next build` + `next start`, `vite build` with `api/` run as Vercel runs it | What only a build breaks: env inlining, ESM resolution in functions, the production CSP |
| Production smoke | Playwright (`pnpm smoke`), nightly | The deployed demo, read-only | A fresh room reaches a live connection with eight slices; both CSPs |
| Size | `size-limit` (`pnpm size`) | The built overlay | The 15 KB budget |

Rules:

- **Spec tags in test names**: `it('[spec 9.6] fixed under a transform ancestor is classified as flow')`. `grep -rn "spec 9.6"` shows the proof. Sections are the spec's own structure, so there is no second requirement list to maintain; a renumbering is one grep.
- **Layout needs a browser.** jsdom returns zero rects. Anything that calls `getBoundingClientRect`, `getClientRects` or `getComputedStyle` is tested in browser mode or Playwright. Everything else is Node or jsdom.
- **Assert what a user sees**: a pin box inside a slice box, sidebar text, the HUD's rows and counter. Unit tests exist for edge cases e2e cannot reach (the toolbar's rule).
- **Each rule is proven once, at the cheapest layer.** `resolve()` states are protocol unit tests; one e2e per state proves the wiring.
- **Chromium only.** The suite runs in Chromium locally and in CI. Firefox and Safari are not covered; their differences (`ancestorOrigins`, third-party cookies) are listed in the README's known limits.
- **Secrets stay out of PR CI.** Specs tagged `@realtime` need a Liveblocks key and create ≤ 3 comments per run; everything else runs against the real review app in local mode, with `tests/e2e/fixtures.ts` failing any request to Liveblocks (SPEC §13.3).
- `expect.requireAssertions` is on in every Vitest config.

## Consequences

- Two browser test stacks share one Chromium install: Vitest browser mode for geometry units, Playwright for e2e. One extra config file; no second browser download.
- Coverage (`pnpm coverage`) counts the Vitest layers only; components, hooks and the site's routes are proven by the e2e layer.
- The review app gets `src/preview/bridge.ts`, `src/room/threads.ts` and similar plain modules with tests; components render their output and stay thin (AGENTS.md rule 4).
- `pnpm check` needs Chromium for the overlay package. CI installs it for e2e anyway.
