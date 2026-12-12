# ADR-010: A slice anchor has no page-position fallback

- Status: Accepted

## Context

A thread stores a point inside a slice: `{ sliceId, xRatio, yRatio }` (SPEC §10.2). Usually the overlay can measure that slice and draw the pin. One case is left over: the slice is on the page but has no measurable box (`unlocatable`: its markers enclose a page-sized gap, SPEC §9.7). The question is what to draw then.

The rule for this project is one reliable mechanism per job, with no fallback paths: a fallback is a second implementation that runs exactly when the first has failed, and is tested least.

## Decision

A slice anchor on an `unlocatable` slice resolves to `unplaced`: no pin, and the sidebar says "Can't locate on this page". The thread stays in the open list, readable and resolvable. `resolveAnchor` and `classifyAnchor` take the anchor and the slice statuses, nothing else.

`page` anchors (points outside every slice) are a separate kind, not a fallback: a dashed pin at document ratios, "Approximate position" in the sidebar.

## Alternatives rejected

- **Store a page-ratio snapshot with every thread and draw there** (document ratios, as Prismic's toolbar anchors comments). The pin would sit where the slice was in the document when the thread was created: after a reorder, a content edit above, or at another width that is a different place, shown as if it were close. It is the drift SPEC §10.7 holds against document ratios, brought in for exactly the case where detection already failed, and it carries its own path through every layer: two metadata fields, a field in each message direction, a parameter on the anchor functions.
- **Fall back to the slice's start marker.** A second detection mechanism inside the fallback; unlocatable means the marker range is not trustworthy in the first place.

## Consequences

- One position per thread. A thread on an unlocatable slice has no pin until the slice can be measured (at another width, or once the site's markers are fixed). Scroll-to from the sidebar does nothing for it, as for a hidden slice.
- Thread metadata is seven flat fields. `fromThreadMetadata` drops keys it does not know, so metadata written by another version of the app still parses.
- Re-attach is offered for orphaned threads only; an unplaced thread can be read and resolved.
