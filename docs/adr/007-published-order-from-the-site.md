# ADR-007: The review app learns the published slice order from a rendering without `?order`

- Status: Accepted

## Context

The "•" on Simulated edit (SPEC §7.6) and the base of Move up, Move down and Remove need the order the page was **published** in. The room stores only the simulated order per page. `lr:slices` reports the order the page renders now, and once the site re-renders in the simulated order (ADR-003) that is the simulated order; a removed slice is absent from the DOM altogether. So the current rendering cannot say what was published.

The site is the one that knows: it renders the published order whenever its URL has no `order` parameter, and the overlay sends the full `href` with every `lr:slices`.

## Decision

The review app keeps, per page key, the slice list last reported from a URL without `order` (`rememberPublished` in `apps/review/src/room/simulated-order.ts`). That list is the published order; the dot and the three edits use it.

Until a page has been seen without the parameter, the review app **holds back the stored order**: it sends `lr:demo-set-order` with `null`, which the site ignores on a URL without `order`. Every load of the frame starts without the parameter and site links carry none, so the page renders its published order, reports it, and only then receives the stored order. The hold-back is what orders the two events: a frame that loads in a background tab schedules no measuring frame (SPEC §9.8) and reports nothing, while the handshake still completes, so without it the first report could already carry `?order`.

Selection liveness and orphan classification keep using the rendered list: a removed slice *is* gone from the page.

## Alternatives rejected

- **A field in `SliceInfo`** (the site marks each slice with its published index): a protocol field for a demo mechanism, and it still cannot describe a slice that is no longer in the DOM.
- **A second Storage map** holding the published order captured at the first edit: it goes stale when the document is republished while an order is stored.

## Consequences

- No protocol or Storage field for it. The review app depends on the demo site's parameter name `order` (one constant); a customer site would have no simulated edit at all, so the coupling stays inside the demo mechanism of ADR-003.
- The memory is per tab. A reloaded tab or a second tab applies the stored order after its frame's first report, which a hidden frame sends only once it becomes visible; until then the page shows the published order. `simulated-edit.spec.ts` covers both cases with frames that load hidden.
