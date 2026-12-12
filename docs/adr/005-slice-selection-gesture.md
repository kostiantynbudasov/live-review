# ADR-005: A slice is selected by its label chip

- Status: Accepted

## Context

In browse mode the overlay has `pointer-events: none`, so a click reaches the site: links and buttons keep working inside the review frame. Selecting a slice (for the simulated edit, or to show a peer what you are looking at) therefore needs a gesture that does not take a plain click away from the site.

## Decision

- Hovering a slice shows its highlight and a label chip (`Mixed cards · 3`). The chip has `pointer-events: auto`; clicking it selects the slice and posts `lr:select-slice`. `Esc` clears.
- The debug HUD can also select (`lr:scroll-to { kind: "slice" }` plus `lr:set-selection`).

## Alternatives rejected

- **A modifier + click on the slice.** Every modifier is taken by the browser on links, and most slices contain links: Alt+click downloads the target in Chrome and Edge, Option+click in Safari, Shift+click opens a window, Ctrl/Cmd+click a tab.
- **A plain click selects.** The site would stop being usable inside the frame.

## Consequences

- A plain click anywhere on the page stays the site's. No modifier key is overloaded.
- The chip must be reachable: it is drawn at the top-left of the slice box, moved inside the viewport when the slice is taller than the viewport, and never under the sticky header (the pinned layer draws above the clipped flow layer).
