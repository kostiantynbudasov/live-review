# ADR-009: Occlusion at the bottom edge is a band, like the top

- Status: Accepted

## Context

SPEC §9.6 step 3 clips the overlay's `flow` layer below the bottom of every `sticky`/`fixed` slice stuck at the top (`topInset`), so pins of content that scrolls under a sticky header disappear under it instead of floating over the header. A slice fixed to the bottom of the viewport (a promo bar, `promo_bar` on `/promo`) is the mirror case: content scrolls under it, and its pins must not be drawn over the bar.

The options were:

1. **A band at each edge, one `clip-path: inset(top 0 bottom 0)`.** `bottomInset` is the viewport height minus the top of every `fixed` slice that reaches the bottom edge (`rect.bottom ≥ viewport.height − 1`) and every `sticky` slice stuck on it (`|rect.bottom − viewport.height| ≤ 1`). One read loop, one style write, a few dozen bytes of the 15 KB budget.
2. **A hole per covering slice** (`clip-path: path(evenodd …)` or one mask per slice). Exact for narrow fixed widgets (a corner badge), but a second clipping path next to the band, rewritten whenever any pinned slice moves and more bytes in a bundle with a 15 KB budget.
3. **Z-order aware clipping** (compare stacking contexts to decide what really covers what). Needs `getComputedStyle` per frame or a stacking model the overlay cannot keep cheaply; out of scope for a measuring layer.

## Decision

Option 1. `tracker.ts` computes `bottomInset` next to `topInset`, in the same loop: a slice that touches the top edge counts toward `topInset` only (unchanged behaviour); otherwise a `fixed` slice whose bottom reaches the bottom edge counts toward `bottomInset`, and a `sticky` slice only while its bottom sits on that edge. The rules differ because the edges are not symmetric for sticky content: a `top: 0` sticky slice reaches `top ≤ 1` only once it is stuck (or at the very top of the page, where nothing scrolls under it), but every sticky slice that scrolls in from below has its bottom past the viewport's bottom edge without being stuck. Counting it would clip the flow layer from its top edge down, across the full width, for as long as it scrolls in (`overlay.test.ts` › "the bottom occlusion band"). `draw.ts` writes a single `inset(topInset 0 bottomInset 0)` on the flow layer. The pinned layer is never clipped, so the bar's own pins, outline and the cursors on it stay visible.

The demo bar lives on its own page, `/promo`, not on the homepage: the hit-test gives pinned slices priority, so a bar over the bottom ~64 px of every viewport would take clicks meant for the homepage's own slices.

## Consequences

- Pins, cursors and outlines of flow slices that scroll under a bottom bar are hidden and not clickable there, as under the sticky header (`tests/e2e/fixed.spec.ts`).
- The band is full width. A narrow fixed slice at an edge (a corner badge), or a narrow sticky slice while it is stuck at an edge, also hides flow pins beside it, in the band it spans; this holds at both edges. Listed in README "Known limits". A sticky slice scrolling in from below does not set `bottomInset`; the rule cannot tell a stuck slice from one whose bottom merely sits on the bottom edge (for a frame mid-scroll, or a narrow sticky slice that is last on the page while the page is scrolled to its end), which would take a `getComputedStyle` call per frame.
- Widgets that are not slices (chat bubbles, consent managers) never count: only discovered slices set an inset (SPEC §12.3 is unchanged).
- Move up/down on a fixed slice changes its place in the slice list, not on screen: the page looks the same, and only the slice's chip number and the "Simulated edit •" dot change, which is expected.
- The `/promo` page renders a 112 px spacer after its slice zone when it has a `promo_bar` (in the site, not the overlay; outside every slice, so Move up/down does not move it), so the end of the last slice can be scrolled above the bar.
