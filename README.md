# Live Review

[![CI](https://github.com/kostiantynbudasov/live-review/actions/workflows/ci.yml/badge.svg)](https://github.com/kostiantynbudasov/live-review/actions/workflows/ci.yml)
[![Production smoke](https://github.com/kostiantynbudasov/live-review/actions/workflows/smoke.yml/badge.svg)](https://github.com/kostiantynbudasov/live-review/actions/workflows/smoke.yml)

**[Try it live → live-review-demo.vercel.app](https://live-review-demo.vercel.app)**

![Anna comments on Mixed cards; Boris sees the pin follow the slice and then land in Orphaned](docs/demo.gif)

## What is this?

When a team reviews a website before it goes live, feedback usually arrives as screenshots and
messages like "the third block from the top looks off". By the time someone acts on it, the page
has changed, and nobody is sure which block was meant.

Live Review lets people review the real page together. Open a link and you see the actual
website, with your colleagues' cursors moving on it. Click anywhere to leave a comment: it sticks
to that **section** of the page, not to a spot on the screen. If an editor moves the section, the
comment moves with it. If the section is deleted, the comment doesn't float over something
unrelated; it is set aside as *orphaned*, so nothing gets lost.

This repository is a working demo. The website is built with [Prismic](https://prismic.io), a
content system where pages are assembled from sections called *slices*; the shared cursors and
comments run on [Liveblocks](https://liveblocks.io), a service for real-time collaboration.

## Try it in one minute

1. Open [the demo](https://live-review-demo.vercel.app) and click **Open as Anna**.
2. Back on the first tab, click **Open as Boris**: the same room opens as a second person. Put
   the two tabs side by side.
3. Move the mouse over the site in Anna's tab. Each section gets an outline and a label such as
   *Mixed cards · 3*, and Boris sees a cursor named "Anna" on the same spot.
4. Press `C`, click inside a section, write a comment and press **Send**. A numbered pin appears
   in both tabs.
5. Click the section's label, then **Simulated edit → Move up**: the section jumps and the pin
   goes with it. **Remove** sends the thread to *Orphaned*; **Reset to published order** brings
   everything back.

The simulated edit never changes the real site; it re-renders the page in another order to show
what happens when an editor does. Demo rooms expire after 24 hours, and the comment quota is
shared by every visitor, so please keep it to a few comments.

## How it works

Step by step, from what you see to what makes it work.

### 1. Two windows, one page

The review app is its own website. It shows the reviewed site inside a frame (an `iframe`), so
the site runs exactly as visitors see it, at any device width.

```mermaid
flowchart LR
  subgraph R["Review app · live-review-demo.vercel.app"]
    UI["Top bar, sidebar, comments"]
    subgraph F["iframe · live-review-site.vercel.app"]
      S["The real site"] --- O["Overlay: outlines, pins, cursors"]
    end
  end
  UI <-->|"postMessage, validated both ways"| O
```

The two live on different domains, so the browser keeps them apart: they can only exchange
messages, and each side checks who sent a message and what is in it before using it.

### 2. Finding the sections

When the site sees it is framed by the review app (and only then), it loads one small script, the
**overlay** (under 15 KB). The overlay finds the page's slices, measures them, and draws outlines,
pins and other people's cursors in a layer of its own on top of the page. It has no network
access and no secrets: it only draws what the review app tells it to.

### 3. A comment is an address inside a section

A pin is not stored as "690 pixels from the left". It is stored as a point inside a slice:

```
{ sliceId: "mixed_cards$…", xRatio: 0.72, yRatio: 0.40 }   // 72 % across, 40 % down
```

Every window turns that address back into pixels with its own layout. Anna on a wide screen and
Boris on a phone-sized frame see the pin on the same spot of the same section, and when the
section moves, so does the pin.

### 4. Everyone sees the same thing

```mermaid
sequenceDiagram
  participant A as Anna's tab
  participant L as Liveblocks
  participant B as Boris's tab
  A->>A: overlay: pointer is at 72 % / 40 % of Mixed cards
  A->>L: presence: cursor = that address
  L->>B: Anna's presence changed
  B->>B: overlay draws "Anna" at 72 % / 40 % of its own Mixed cards
```

Cursors and selections travel as *presence*, which disappears when a tab closes. Comments are
*threads*, stored in the room, with the address in their metadata.

### 5. When the page changes

Each time the page is measured, every comment's address goes through one function: the section is
there → draw the pin; it is hidden at this width → say so; it is gone for good → list the thread
under **Orphaned · slice removed**, with **Re-attach** and **Resolve**. "Orphaned" is computed,
never written, so restoring the section restores the pin.

### 6. Who trusts whom

- The site lets only itself and the review app frame it, and loads the overlay only for the review app. The review app itself refuses to be framed by anyone.
- The overlay talks only to the origin it was loaded from; nothing is ever sent to "anyone".
- The Liveblocks secret key lives only on the server. The browser asks
  `/api/liveblocks-auth` for a short-lived signed token and connects with that.

The full model, with every endpoint and what protects it, is in [`SECURITY.md`](SECURITY.md).

## Run it locally

```bash
git clone https://github.com/kostiantynbudasov/live-review.git && cd live-review
pnpm i
pnpm dev
```

Open http://127.0.0.1:5173 and click **Open as Anna**. The site runs on http://localhost:3000; open
the review app on `127.0.0.1`, not `localhost`, so the two are different *sites*, as in
production. If port 3000 is taken: `SITE_PORT=3001 SITE_ORIGIN=http://localhost:3001 pnpm dev`.

Without a key the room runs in **local mode**: everything works in one tab, nothing is shared, and
the top bar says so. For two people in one room, create a free Liveblocks project and:

```bash
cp .env.example .env   # paste the project's *secret* key as LIVEBLOCKS_SECRET_KEY
pnpm dev
```

## Repository layout

| Path                | What it is |
| ------------------- | ---------- |
| `apps/site`         | The reviewed site: Next.js, eight Prismic slices; production reads the Prismic repository, local runs and CI read JSON fixtures of the same documents |
| `apps/review`       | The review app: landing, rooms, sidebar, device switcher, simulated edit; `server/` and `api/` hold the auth, threads and cleanup functions |
| `packages/overlay`  | The script injected into the site: detection, measuring, drawing, input |
| `packages/protocol` | Message schemas and the anchor math shared by overlay and review app |
| `tests/e2e`, `tests/smoke` | Playwright specs across both origins, and the read-only production check |
| `docs`              | [`SPEC.md`](SPEC.md), [decisions](docs/adr), [how agents work here](docs/agents) |

## Testing

| Command       | What runs                                                                                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`  | typecheck, oxlint, oxfmt, Vitest in Node, jsdom and real Chromium, then the repository checks in `scripts/check-*.mjs` (dependency direction, escape hatches, documented paths, timers, the scripts' own tests in isolation) |
| `pnpm coverage` | line coverage of the unit and browser-mode tests, per package: protocol 98 %, overlay 88 %, review-app modules 67 %, site modules 41 % when last measured. React components, hooks and the site's routes are exercised by the e2e specs, which this figure does not count |
| `pnpm size`   | the overlay bundle against its 15 KB budget                                                                                |
| `pnpm e2e`    | Playwright across both dev servers. Specs tagged `@realtime` need `LIVEBLOCKS_SECRET_KEY` and create at most 3 comments per run; every other spec is kept off Liveblocks by `tests/e2e/fixtures.ts` |
| `pnpm e2e:build` | the same key-free specs against production builds (`next build` + `next start`, `vite build` with `api/` run as on Vercel), plus a check that every function loads; catches what only a build breaks |
| `pnpm verify` | all four; what CI runs                                                                                                    |
| `pnpm smoke` | read-only check of the deployed demo: a fresh room reaches `collab: live` with eight slices, both CSPs name each other, and the review app refuses to be framed; nightly in CI |

Every test name carries the spec section it proves, for example `[spec 9.6]`.

## Design decisions

<details>
<summary>Ten decisions and their trade-offs</summary>

1. **Anchors are slice-relative, not page-relative.** Page ratios (what the Prismic toolbar uses) drift when content above changes height or when slices are reordered. Slice anchors cost detection code and an orphan state. Page ratios serve only points outside every slice; a slice the overlay cannot locate gets no pin rather than a pin at a stored page position, and the sidebar says "Can't locate on this page" ([ADR-010](docs/adr/010-no-page-snapshot-fallback.md)).
2. **The overlay is served from the review origin and trusts exactly that origin.** It reads its own script URL, accepts messages only from that origin and the parent window, and never posts to `"*"`.
3. **Liveblocks lives only in the review app.** The overlay is a renderer of the parent's state: no socket, no secret, no 30 KB SDK in the customer's page. `scripts/check-deps.mjs` keeps the dependency direction `protocol ← overlay ← review` and the site standalone ([ADR-002](docs/adr/002-dependency-boundaries.md)).
4. **Vanilla DOM and `zod/mini` under a 15 KB budget**, measured 14.7 KB gzip. Schemas are split per direction so the overlay bundles only what it parses. `pnpm size` fails the build over budget.
5. **Viewport coordinates, re-measured per scroll frame.** Fixed, sticky and normal slices then draw correctly by construction; a `clip-path` hides pins that scroll under a stuck header or under a bar fixed to the bottom ([ADR-009](docs/adr/009-bottom-occlusion-band.md)). A frame reads first, then writes `transform` and `opacity` only.
6. **Detection order: `data-slice-id`, then a DOM `Range` between markers, then "not found".** A Range spans parents in document order; a page-sized Range is reported as unlocatable rather than drawn.
7. **The simulated edit re-renders on the server** through `?order=`, so slices stay server components ([ADR-003](docs/adr/003-simulated-edit-via-server-rerender.md)). The review app learns the published order from the site itself, from a rendering without `?order`, so the "•" survives the re-render without a protocol change ([ADR-007](docs/adr/007-published-order-from-the-site.md)).
8. **Selection is a click on the slice label**, not Alt+click: every modifier is taken by the browser on links ([ADR-005](docs/adr/005-slice-selection-gesture.md)).
9. **Local mode first.** The anchoring story is tested with no key; a live room swaps the in-memory thread store for Liveblocks threads and Storage behind the same interface. Liveblocks' client thread list can miss a thread created seconds before a load, and the SDK's later reads (deltas since the first read) do not bring it in while it is unchanged, so a reloaded tab also merges a REST snapshot, re-read every 4 s while it holds a thread the SDK lacks ([ADR-011](docs/adr/011-thread-list-snapshot.md)).
10. **Prismic in production, fixtures everywhere else** ([ADR-006](docs/adr/006-content-fixtures.md)): the deployed site sets `CONTENT_SOURCE=prismic` and reads the published repository; local runs and CI render the same documents from `apps/site/fixtures/*.json`, so no test depends on a live SaaS.

</details>

## Known limits

### By design

Trade-offs the demo makes on purpose.

- The review app cannot be embedded: it sends `frame-ancestors 'none'` against clickjacking, so it always runs at the top level and frames the site, never the other way round.
- The site's CSP `script-src` must allow the review origin. Widgets the site owns (chat bubbles, consent managers) can cover pins; the overlay stays above them but cannot move them.
- Portals render outside the slice box. Rotated content uses its axis-aligned box. Text reflow moves pins inside a slice.
- Move up/down on a fixed slice (the promo bar on `/promo`) changes nothing on the page: the bar stays where it is, and only its chip number and the "Simulated edit •" dot change. Pins under a stuck header or a bottom bar are hidden in a full-width band, so a narrow fixed slice at an edge, or a narrow sticky slice while it is stuck there, also hides pins beside it.
- A thread whose slice is on the page but cannot be located gets no pin and reads "Can't locate on this page" in the sidebar; it can be read and resolved, not re-attached (Re-attach is offered for orphaned threads only).
- JS-driven motion on a slice nobody is looking at is picked up at the next event; watched slices are re-measured at about 10 Hz.
- Firefox has no `location.ancestorOrigins`, so the referrer decides which script to load. Firefox and Safari are not covered by the automated tests. Markers need `@prismicio/react` 3.5 or later.
- No real accounts: "Open as Anna/Boris" is the login and the room URL is the capability. The auth endpoint is rate-limited in the Vercel Firewall (10 requests a minute per IP), rooms expire after 24 hours, and the Liveblocks Free comment quota is shared by every visitor (10 threads per room in the UI). See [`SECURITY.md`](SECURITY.md).

### Not done yet

Known shortcomings, listed so that nobody mistakes them for finished behaviour.

- **Browsers.** The automated suite runs in Chromium only; Firefox and Safari are not covered. The review app's preview pane uses `overflow: clip` (Chrome 90, Firefox 81, Safari 16) and its stylesheet already uses `:has()` (Chrome 105, Firefox 121, Safari 15.4), so its floor is Chrome 105, Firefox 121 and Safari 16. Older browsers are untested.
- **Expired links.** After the daily cleanup has deleted an expired room, its old link opens a new, empty room under the same id instead of the "This demo room expired" screen.
- **Room full and mid-session expiry.** The state for an 11th connection, and the path from a room error in an open room to the expired screen, are implemented and unit-tested, but have not been seen in a browser against the live service.
- **Thread list after a reload.** A tab that loads seconds after a comment shows it from a REST snapshot, re-read every 4 s while the tab is visible, until a reload or a new comment in that thread; `GET /api/threads` is not rate-limited ([ADR-011](docs/adr/011-thread-list-snapshot.md)).
- **Small screens and keyboard.** A resolved pin can cover text at Mobile 390; `Tab` walks the site's links inside the frame before it reaches the sidebar; in windows narrower than about 1000 to 1250 px (depending on the room id, the font and local mode) the top bar's buttons wrap their labels onto two lines and stand a few pixels taller than the bar, and the local-mode note is cut down to "L…" (full text on hover); below about 760 px the controls no longer fit, so the whole page can scroll sideways; in a live room with more than four other people that can happen in windows up to about 1150 px (estimated, not measured).
- **Prismic end to end.** The chain "an editor publishes → the webhook fires → the site shows the change" works in production but is checked by hand, not by a test; draft previews are configured and unchecked; slice ids are assumed to stay stable when an editor reorders or republishes slices.
- **Performance.** The site is rendered on every request (no page cache), about 0.4 s to first byte.
- **Free-plan limits.** Liveblocks Free allows 200 comments a month for the whole account, shared by the demo and the test suite; GitHub pauses scheduled workflows after 60 days without activity, which would silence the nightly smoke. The cleanup uses Vercel Cron Jobs, which Vercel marks as legacy in favour of Schedules.

## Deploying

Two Vercel projects from this repository: `live-review-site` from `apps/site` (Next.js) and `live-review-demo` from `apps/review` (Vite, with `api/` as functions); both set `ENABLE_EXPERIMENTAL_COREPACK=1` so Vercel uses the pnpm version in `packageManager`. The review app needs `LIVEBLOCKS_SECRET_KEY` and `SITE_ORIGIN`; the site needs `NEXT_PUBLIC_REVIEW_ORIGINS` (without it, production trusts no framing origin) and `PRISMIC_WEBHOOK_SECRET`, the same value as the secret of the repository's Prismic publish webhook pointed at `/api/revalidate` (without it, the route answers 401 and publishes reach the site only on a redeploy). Update `frame-src` in `apps/review/vercel.json` to the site's URL. A daily cron (`vercel.json`, `/api/cleanup` at 04:00 UTC) deletes demo rooms older than 24 h; it needs `CRON_SECRET` in the review project.

## How it was built

Mostly by agents, in small reviewed runs: user-confirmed acceptance criteria, a builder that proves each criterion, a user-tester in a real browser with two tabs, an independent judge, and a hook that stops at one-way doors such as commits and deploys. The rules are in [`docs/agents/REGULATION.md`](docs/agents/REGULATION.md).

## Credits

Prismic SDKs and [`prismicio/next-instant-start`](https://github.com/prismicio/next-instant-start) (Apache-2.0) as the site's starting point; ideas from [`prismicio/prismic-toolbar`](https://github.com/prismicio/prismic-toolbar) (Apache-2.0), no code copied; [Liveblocks](https://liveblocks.io). Not affiliated with or endorsed by Prismic.

## License

[Apache-2.0](LICENSE).
