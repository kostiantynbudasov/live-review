# Review rubric (judge)

Score each area **pass / concern / fail** and cite `file:line`. A single fail means the verdict cannot be APPROVE.

1. **Criteria.** Is every acceptance criterion met, and does its evidence actually prove it? Are there tests that pass whatever the code does: asserting the mock, asserting the implementation instead of the behaviour, or never failing? Was each test-proven criterion seen red on an assertion?
2. **Security of the seam** (SPEC §8.1). Both directions check `event.origin` and `event.source` before parsing; nothing is posted to `"*"`; `lr:ready` goes to the origin that served the overlay; every inbound message passes `parseFromParent` / `parseFromOverlay`; arrays and strings stay bounded; a failing message gets no reply (no oracle); the overlay has no network access and reads no secret; `frame-ancestors` and the review origin allow-list are not loosened.
3. **Correctness.** Handshake races (ack before slices, a second `ready` after an iframe reload, a second `ack`), the `settled` gate before orphan classification, `hidden` versus `orphaned`, idempotent full-state `set-*` messages, connection states, empty and over-limit states, two users at different widths.
4. **Architecture** (checkable rules, `AGENTS.md`):
   - dependencies point one way (`protocol ← overlay ← review`), `apps/site` imports nothing from `packages/*`;
   - anchor math only in `packages/protocol/src/anchor.ts`;
   - logic in plain modules, components thin;
   - no layer added without a rule to protect.
     Fail an over-engineered change as readily as a shortcut.
5. **Geometry and frame budget** (SPEC §9). Viewport coordinates; every trigger only schedules a measure; reads before writes in a frame; overlay writes are `transform`/`opacity` only; no layout write to the site; `getComputedStyle` never per frame; no rAF loop while nothing animates and nothing tracked is visible. A wrong box is worse than no box.
6. **Bundle and protocol.** `pnpm size` passes without a budget change; no new runtime dependency in `overlay` or `protocol` without an ADR; a message change is additive, or flagged as a one-way door.
7. **Tests.** At the cheapest layer that can prove the point (ADR-004); layout in a real browser, never jsdom; named with `[spec x.y]`; assertions on visible outcomes; no new escape hatches; `@realtime` only where Liveblocks is truly needed, with ≤ 3 comments per run.
8. **UX.** The states in SPEC §12.1 (loading, blocked, unsupported, empty, reconnecting, expired, cap reached, room full) exist and are reachable; `C` / `Esc` ignore editable targets; the simulated edit is labelled as a simulation; controls have accessible names; keyboard reaches the sidebar and the mode toggle.
9. **Docs.** A trade-off has an ADR; `FEATURE_MAP.md` and the `SPEC.md` section follow user-visible changes; the README's Decisions and Known limits stay true.

**Verdict:**

- **APPROVE**: nothing above concern.
- **CHANGES**: fixable within the current approach. List each fix.
- **REDESIGN**: the approach itself is wrong. Say what should replace it.

List one-way doors under **Human sign-off** whatever the verdict.
