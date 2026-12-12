# ADR-003: The simulated edit re-renders slices on the server, through a search param

- Status: Accepted

## Context

The demo must prove that a pin follows its slice when an editor moves or removes it, without write access to Prismic (SPEC §7.6). What is being imitated is the Page Builder pushing a new ref that the site renders in place: a server re-render. The demo site also has to keep looking like a Next.js App Router site a customer would ship, with slices as server components.

## Decision

The shared order lives in Liveblocks Storage, per page. The review app sends it to the overlay (`lr:demo-set-order`), and the overlay raises a DOM event, `live-review:demo-order`, on the site. On the site:

- a thin client listener (`src/review/DemoOrderListener.tsx`) calls `router.replace('?order=<ids>', { scroll: false })` on the event, or removes the param on `null`;
- the page, a server component, reads `searchParams.order`, validates it (ids must be a subset of the document's slice ids, at most 200) and renders `<SliceZone>` in that order. Markers are inserted after hydration, and the overlay's `MutationObserver` picks them up;
- `pageKey` stays `location.pathname`, so the search param changes neither the thread query nor the orphan classification. The overlay emits `lr:location` on pathname changes only; `href` in `lr:slices` carries the full URL.

## Alternatives rejected

- **A client component that re-orders fetched slices in the browser.** No round trip, but every slice would have to ship as a client component, and a reader who opens `apps/site/src/slices` would see `"use client"` everywhere: the demo would stop standing for a real site.

## Consequences

- A reorder costs a server round trip (tens of ms locally, 100–400 ms on Vercel) instead of a client re-render.
- Pages with `?order` render dynamically. The published order is always the default.
- The simulation is visibly a server re-render, like a real ref push, and it never writes to Prismic.
