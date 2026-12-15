# Live Review — specification

Live Review is a small public demo of review tooling for a headless-CMS site. A Next.js site built from Prismic slices is shown in an iframe inside a separate review app (React + Vite) on another origin. A small overlay script (vanilla DOM + `zod/mini`, at most 15 KB gzip, in a Shadow DOM) runs inside the site: it finds the slices, draws highlights, comment pins and other people's cursors, and talks to the review app through a typed `postMessage` protocol. Liveblocks provides presence and comment threads; all of that data lives in the review app, and the overlay only renders what it is told.

The central idea: a pin and a cursor are attached to a **slice instance** (`{ sliceId, xRatio, yRatio }`), not to a page position. A pin therefore moves with its slice when slices are reordered, and when the slice is deleted its thread becomes **orphaned** instead of pointing at whatever took its place.

---

## 1. Goals and non-goals

### Goals

- Comment pins and live cursors stay attached to the right slice when slices move, and a thread whose slice was deleted becomes orphaned instead of floating somewhere wrong.
- A careful cross-origin embedded preview: an origin allow-list, a handshake, zod-validated messages, explicit target origins, Shadow DOM isolation, and no damage to the host site.
- Collaboration keeps working past the happy path: a room per session, connection-status UI, consistent shared state for the simulated edit, and hidden versus orphaned slices.
- Sound geometry on the three known weak spots (fixed/sticky/transform, markers in different parents, animations), each with a stated cost and a test.
- Easy to run: `pnpm i && pnpm dev`, with one optional `.env` value. A public demo URL with no sign-up. Green CI with a bundle-size budget.
- Every decision is explainable: each one has its trade-off in this specification or in an ADR under `docs/adr/`.

### Non-goals

- Editing content. The demo never writes to Prismic. Reordering or removing slices is a clearly labelled **simulation** (§7.6).
- Real authentication or user accounts. There are two fake users with ID tokens.
- The AI reviewer (§16 only).
- Prismic draft previews inside the review app: it shows published content. The site keeps the starter's preview routes and the repository has a preview configured (§7.1), so an editor can open a draft on the site itself.
- Pixel-perfect anchoring inside reflowing text. Anchors are slice-relative ratios (§10.6 lists what that costs).
- Mobile-first review UI. The review app targets desktop. The *previewed* site can be shown at mobile width.
- Internationalisation. Visible strings are English.

---

## 2. Demo script

What a viewer sees, with two browser windows side by side (Anna left, Boris right). The README shows the same steps as `docs/demo.gif`.

| Step | Anna | Boris | What it shows |
|---|---|---|---|
| 1 | Landing → **Open as Anna** | **Open as Boris** from the same landing | The same room in two tabs within seconds |
| 2 | Moves the pointer over the "Mixed cards" slice | Sees Anna's labelled cursor and the slice outline | Presence anchored to a slice |
| 3 | Presses **C**, clicks inside Mixed cards, types a comment, sends | The pin appears on the same spot; the thread appears in the sidebar | Comment pin and thread sync |
| 4 | Selects Mixed cards by its label chip, then **Simulated edit → Move up** | The slice moves up; the pin moves with it; Anna's cursor stays on the slice | A pin follows its slice, not a page position |
| 5 | **Simulated edit → Remove** | The pin disappears; the thread moves to "Orphaned · slice removed" | Orphan detection |
| 6 | Scrolls: the sticky nav bar covers content, and pins under it are clipped | The view stays consistent | Sticky handling |

---

## 3. Glossary

| Term | Meaning in this project |
|---|---|
| **Slice** | A Prismic content section model (e.g. `hero`) and the React component that renders it. Holds fields, including repeatable groups, but never other slices. |
| **Slice zone** | The ordered, flat list of slice instances on a page (`page.data.slices`), rendered by `<SliceZone>`. |
| **Slice instance id** | The unique id of one slice in one document, shape `<slice_type>$<uuid>`, e.g. `hero$f1d2892a-8b73-4102-ab34-d572fc2ef699`. Stays the same when slices are reordered. Duplicating a slice gives a new id. |
| **Variation** | A named alternative model and layout of one slice (`default`, `sticky`, …). Variations exist only at slice level. |
| **Page type** | A routable content type whose documents are pages (`homepage`, `page`). |
| **Document** | One content entry of a type (one page, or one reusable `cta_block`). |
| **Ref** | An immutable snapshot id of the repository's content. Every publish creates a new master ref. Previews use a draft ref. Every Content API query names a ref. |
| **Preview** | Rendering draft content through a preview ref (cookie `io.prismic.preview` + Next.js Draft Mode). Not driven by the review app. |
| **Overlay** | The script inside the site iframe. It measures slices and draws highlights, pins and cursors in a Shadow DOM layer. |
| **Highlight** | The outline and label chip drawn around a hovered or selected slice. |
| **Pin** | The on-page marker of a comment thread. |
| **Anchor** | A serialisable position: `{ kind: "slice", sliceId, xRatio, yRatio }` or `{ kind: "page", xRatio, yRatio }`. |
| **Thread** | A Liveblocks comment thread. Its metadata stores the anchor. |
| **Presence** | Per-connection, ephemeral Liveblocks state (cursor anchor, selected slice). |
| **Room** | A Liveblocks room. Here, one per demo session (`lr-demo:<random>`). |
| **Local mode** | A room on a server without a Liveblocks key: single-tab threads, no presence (§11.7). |
| **Orphaned thread** | A thread whose `sliceId` is absent from the page's settled slice list. It is listed but not drawn. |
| **Hidden slice** | A slice present in the DOM but with no box at this width (e.g. `display: none` on mobile). Its pins are hidden, not orphaned. |
| **Unlocatable slice** | A slice whose id is on the page but for which no trustworthy box can be computed (§9.1, §9.7). Its threads are listed without a pin. |
| **Snapshot-only thread** | A thread present in the `GET /api/threads` snapshot and absent from the SDK's thread list (§11.6). |
| **Handshake** | `lr:ready` (overlay → parent) then `lr:ack` (parent → overlay). Nothing else is processed before it completes. |
| **Origin** | scheme + host + port. The site and the review app always run on different origins, and on different *sites* (§5.3). |

---

## 4. Architecture

### 4.1 Components

| Component | Origin (prod / dev) | Responsibility |
|---|---|---|
| **Site** (`apps/site`, Next.js App Router) | `https://live-review-site.vercel.app` / `http://localhost:3000` | Renders Prismic slices. When embedded by an allow-listed origin, loads the overlay script and turns off its review-hostile widgets. Stands for a customer's site: it imports nothing from `packages/*`. |
| **Review app** (`apps/review`, React + Vite) | `https://live-review-demo.vercel.app` / `http://127.0.0.1:5173` | Landing, room UI, iframe host, the only Liveblocks client, thread sidebar. Serves `/overlay/v1.js`. Hosts the three functions below. |
| **Overlay** (`packages/overlay`) | Served from the review origin, runs in the site's document | Slice detection, geometry, drawing, pointer → anchor. No network, no Liveblocks, no secrets. |
| **Protocol** (`packages/protocol`) | Library | `zod/mini` message schemas, anchor types and pure anchor math. Shared by the overlay and the review app. |
| **Auth function** (`api/liveblocks-auth.ts`, logic in `server/auth.ts`) | Review origin | Validates the room id and the fake user, creates the room if needed, enforces the 24 h TTL, returns an ID token (§11.2). |
| **Threads snapshot** (`api/threads.ts`, logic in `server/threads.ts`) | Review origin | `GET /api/threads?room=`: a read-consistent REST snapshot of a room's threads, merged in the browser for the threads the SDK's list lacks (§11.6). |
| **Cleanup cron** (`api/cleanup.ts`, logic in `server/cleanup.ts`) | Review origin | Daily: deletes `lr-demo:` rooms older than the TTL (§11.8). |
| **Liveblocks** | SaaS | Presence, threads, the room's small Storage object (simulated orders). |
| **Prismic** | SaaS | Content API (public, no token) for the production site. |

### 4.2 Data flow

```mermaid
flowchart LR
  subgraph Browser_Anna["Anna's tab — review origin"]
    RA["Review app (React)\nLiveblocks client"]
    subgraph IF_A["iframe — site origin"]
      SA["Site (Next.js)\nslices + markers"]
      OA["Overlay (Shadow DOM)"]
    end
  end
  subgraph Browser_Boris["Boris's tab — review origin"]
    RB["Review app"]
    subgraph IF_B["iframe — site origin"]
      OB["Overlay"]
    end
  end
  P[("Prismic Content API\npublic repo")]
  LB[("Liveblocks room\npresence · threads · storage")]
  API["/api/liveblocks-auth (ID token)\n/api/threads (snapshot)"]

  P -->|"published ref"| SA
  SA -->|"loads /overlay/v1.js\n(only if embedded by allow-listed origin)"| OA
  OA <-->|"postMessage lr:*\n(zod, explicit origin)"| RA
  RA -->|"room, user"| API
  API -->|"identifyUser · getThreads"| LB
  RA <-->|"WebSocket"| LB
  RB <-->|"WebSocket"| LB
  RB <-->|"postMessage lr:*"| OB
```

### 4.3 The cursor round-trip (the core loop)

1. Anna's pointer moves inside the iframe. The overlay hit-tests the measured slice rects and builds an anchor `{ kind: "slice", sliceId, xRatio, yRatio }`. It posts `lr:pointer` at most once per animation frame, and only when the anchor changed.
2. The review app calls `updateMyPresence({ cursor })`. Liveblocks throttles to 50 ms (`throttle` option; the default is 100 ms).
3. Boris's review app reads `useOthers()`, maps it to `lr:set-peers`, and posts it to his overlay.
4. Boris's overlay resolves each anchor against **his** layout (his slice order, his viewport width) and draws the cursor.

Anchors travel; pixels never do. That is why a cursor still lands on the right slice when the two users have different widths or scroll positions.

---

## 5. Repository layout

```
live-review/
├─ apps/
│  ├─ site/                      # Next.js App Router, based on prismicio/next-instant-start
│  │  ├─ prismic.config.json     # repositoryName, routes (route resolver)
│  │  ├─ customtypes/            # homepage, page, cta_block (managed with the Prismic CLI)
│  │  ├─ fixtures/               # homepage, about, promo in Content API shape (§7.7)
│  │  ├─ src/slices/             # one folder per slice: index.tsx + model.json
│  │  ├─ src/app/                # layout, /, /[uid], /blocked, /api/{preview,exit-preview,revalidate,analytics}
│  │  ├─ src/content/            # content source: fixtures or the Prismic repository
│  │  ├─ src/review/             # ReviewBridge (overlay loader), allowlist, useReviewMode, DemoOrderListener, order
│  │  └─ src/widgets/            # CookieBanner, Analytics
│  └─ review/                    # React + Vite
│     ├─ api/                    # Vercel Functions: liveblocks-auth.ts, threads.ts, cleanup.ts
│     ├─ server/                 # Web-standard handlers shared by api/ and the Vite dev plugin
│     ├─ vite/                   # dev plugins: the handlers, and the overlay built in watch mode
│     ├─ src/landing/            # "Open as Anna / Boris", room ids
│     ├─ src/room/               # room gate, Liveblocks room, presence, threads, sidebar, top bar
│     ├─ src/preview/            # iframe host, handshake state machine, device widths
│     ├─ src/hud/                # debug HUD
│     └─ vite.overlay.config.ts  # the overlay as an IIFE library → /overlay/v1.js
├─ packages/
│  ├─ protocol/                  # zod/mini schemas, Anchor types, pure anchor math (+ unit tests)
│  └─ overlay/                   # vanilla DOM overlay (+ Vitest browser-mode tests)
├─ tests/
│  ├─ e2e/                       # Playwright specs
│  ├─ smoke/                     # read-only check of the production demo
│  └─ fixtures/harness/          # static pages for the overlay's geometry edge cases
├─ scripts/                      # repository checks (check-*.mjs), their tests, serve-review-build.mjs
├─ docs/adr/                     # decisions with trade-offs
├─ docs/agents/                  # agent rules, review rubric, feature map, checks
├─ .github/workflows/            # ci.yml, smoke.yml
├─ AGENTS.md                     # house rules
├─ .size-limit.json
└─ .env.example                  # LIVEBLOCKS_SECRET_KEY=sk_dev_…
```

The protocol is its own package because the overlay and the review app must agree on the schemas at compile time, and the package is the one place to read to understand the contract. Anchor math lives there too, because both sides need it: the overlay to create and resolve anchors, the review app to classify orphans and sort threads.

The repository is written mostly by coding agents under a fixed process (confirmed acceptance criteria, evidence per criterion, an independent review, and a hook that asks a human at irreversible actions). The rules are in `docs/agents/REGULATION.md`; they are process, not product, and this specification does not depend on them.

### 5.1 Tooling

| Concern | Choice | Version |
|---|---|---|
| Package manager | pnpm workspaces, pinned with `packageManager` | pnpm 12.23.0 |
| Node | `engines.node` | ≥ 24 |
| Site | `next` / `react` / `react-dom`; `tailwindcss` | 16.5.1 / 19.3.1 / 19.3.1; 4.3.5 |
| Prismic | `@prismicio/client` / `@prismicio/react` / `@prismicio/next` | 7.23.1 / 3.5.1 / 3.0.0 |
| Review app | `vite` / `@vitejs/plugin-react` | 8.4.2 / 6.3.1 |
| Liveblocks | `@liveblocks/client`, `@liveblocks/react`, `@liveblocks/node` | 3.25.2 |
| Validation | `zod` (imported as `zod/mini`) | 4.6.7 |
| Unit tests | `vitest`, `@vitest/browser-playwright`, `@vitest/coverage-v8`; `jsdom` for review-app logic | 5.1.2; 31.1.0 |
| End-to-end | `@playwright/test` | 1.65.2 |
| Lint / format | `oxlint` / `oxfmt` | 1.97.0 / 0.82.0 |
| Types | `typescript` | 5.9.3 |
| Size budget | `size-limit` + `@size-limit/file` | 14.3.0 |

`@prismicio/react` must be 3.5.0 or later: that release introduced the slice comment markers the overlay's second detection path reads (§7.3), and 3.5.1 fixes their anchors after a Suspense reveal. The thread UI (sidebar, composer) is the review app's own; `@liveblocks/react-ui` is not used.

### 5.2 Scripts

- `pnpm dev` runs `pnpm -r --parallel dev`: the site on `localhost:3000` and the review app on `127.0.0.1:5173`, whose dev server also builds the overlay in watch mode and serves it at `/overlay/v1.js`. The site's port follows `SITE_PORT` (default 3000) and the review app frames `SITE_ORIGIN` (default `http://localhost:3000`), for machines where port 3000 is taken.
- `pnpm check` runs typecheck, `oxlint --deny-warnings`, `oxfmt --check`, the unit tests, and the repository checks: `scripts/check-deps.mjs` (§5.4), `check-escape-hatches.mjs`, `check-docs-paths.mjs`, `check-intervals.mjs`, `check-isolated-tests.mjs`, and `node --test "scripts/*.test.mjs"`.
- `pnpm coverage` runs the unit tests with v8 coverage, one text summary per package.
- `pnpm size` builds the overlay and runs `size-limit`.
- `pnpm e2e` runs Playwright against the two dev servers, which it starts itself. Specs tagged `@realtime` run only when `LIVEBLOCKS_SECRET_KEY` is set (§13.3).
- `pnpm e2e:build` runs the key-free specs against production builds (§13.4).
- `pnpm verify` = `pnpm check && pnpm size && pnpm e2e && pnpm e2e:build`: everything CI runs on a push.
- `pnpm smoke` checks the deployed demo, read-only (§14.3).

### 5.3 Two-minute setup

1. `git clone … && cd live-review`
2. `pnpm i && pnpm dev`
3. Open `http://127.0.0.1:5173`, then click **Open as Anna**.

Without a key the room runs in local mode (§11.7). For presence and shared comments, create a free Liveblocks project, `cp .env.example .env`, paste the **secret** key (`sk_dev_…`) as `LIVEBLOCKS_SECRET_KEY`, restart, and click **Open as Boris** too.

Defaults that make this possible: `SITE_ORIGIN=http://localhost:3000`, the review origin `http://127.0.0.1:5173` as the site's only trusted framing origin outside production, and page content read from fixtures (§7.7).

**Why `localhost` versus `127.0.0.1`:** two ports on one host are different *origins* but the same *site*, so cookies would still flow and hide real third-party-cookie behaviour. Different hosts make dev and CI cross-site, like production (`*.vercel.app` is on the Public Suffix List, so two `vercel.app` subdomains are cross-site). Always open the review app on `127.0.0.1`, never `localhost`.

### 5.4 Dependency boundaries

Dependencies point one way, `protocol ← overlay ← review`, and the rule is checked, not only drawn (ADR-002):

- `packages/protocol` depends on `zod` only.
- `packages/overlay` depends on `protocol` only: no framework, no Liveblocks, no network, no secrets.
- `apps/site` imports nothing from `packages/*` or Liveblocks. It only loads `/overlay/v1.js` by URL.

`scripts/check-deps.mjs` enforces this in `pnpm check`; with pnpm's hoisting the claims "the customer site knows nothing", "the overlay is a dumb renderer" and "15 KB" would otherwise erode silently. Adding a runtime dependency to `overlay` or `protocol` needs an ADR, and raising `.size-limit.json` needs a human decision.

---

## 6. Content modelling: Prismic pages are flat on purpose

### 6.1 The rule

- A page is **a flat list of slices**. A slice holds fields, including repeatable groups, but **never other slices**.
- **Variations exist only at slice level.** There are no variations of a field or of a group item.
- **A repeatable group cannot contain another repeatable group** (Prismic docs, *Repeatable group*). The docs do not say whether a *non-repeatable* group may hold a repeatable one, so the demo does not rely on it.

### 6.2 Why Prismic keeps pages flat, and what it costs

- **Why:** editors compose pages from developer-owned, pre-designed sections, so they cannot build a layout the design system never anticipated. Developers own layout, spacing and responsiveness in code. Flat lists are also easy to reorder, diff, preview and comment on, which is why anchors can be slice ids at all.
- **Cost:** each new combination ("a card that is sometimes a quote") needs a developer, a model change and a deploy. Some reuse becomes awkward (shared blocks need a document link). Models with many conditional fields show editors fields that do not apply.

### 6.3 Workarounds for "polymorphic children", all present in the demo content

| # | Pattern | Demo slice | Trade-off |
|---|---|---|---|
| 1 | **Select inside a group** switches how each item renders | `mixed_cards`: group `items` with `kind: Select(Quote, Stat, Image)` and the union of fields (`quote_text`, `quote_author`, `stat_value`, `stat_label`, `image`) | One slice, any mix of item kinds. Editors see fields that do not apply to the chosen kind. Validation lives in code (the component ignores irrelevant fields). |
| 2 | **Link to another document** for reusable blocks | `call_to_action`, variation `shared`, has a content relationship to a `cta_block` document (title, text, button), read with `fetchLinks` | Edit once, appears everywhere. The content is not visible inline in the page editor. |
| 3 | **A separate variation per layout** | `nav_bar` (`default` / `sticky`), `call_to_action` (`default` / `shared`) | Each variation has its own fields and screenshot. The variation count grows quickly. |
| 4 | **Settings editors must not change stay in code** | Max widths, colours, animation durations, the sticky offset | Design integrity. Changing them needs a deploy, which is the point. |

### 6.4 Types and slices

**Page types**
- `homepage`: single, route `/`. Slice zone: every slice below except `promo_bar`.
- `page`: repeatable, UID, route `/:uid`. The same slice choices plus `promo_bar`. Two documents: `about` (navigation inside the iframe, two slices of one type) and `promo` (a bar fixed to the bottom of the viewport).

**Custom type (not a page)**
- `cta_block`: repeatable, non-routable. Fields: `title` (Text), `text` (Rich Text), `button` (Link with text).

**Slices** (every slice root gets `data-slice-id`, `data-slice-type` and `data-slice-variation`, except where noted)

| Slice | Variations | Edge case it exercises |
|---|---|---|
| `nav_bar` | `default`, `sticky` | `position: sticky; top: 0`: the sticky geometry path and the top occlusion band (§9.6). |
| `hero` | `default` | Large slice, images (`load` re-measure), overflow hidden. Its interface image is a picture of Live Review itself (§7.7). |
| `card_grid` | `default` | Repeatable group. |
| `mixed_cards` | `default` | Select-in-Group (§6.3 #1). The main demo slice. |
| `reveal_banner` | `default` | On first intersection it animates `transform: translateY(80px) → 0` over 700 ms. Has a "Replay animation" button and a card rotated by `-3deg`. Exercises §9.8 and the rotated-box limit. |
| `split_feature` | `default` | **Multi-root**: returns a fragment `<section>` + `<aside>` with no wrapper and **no** `data-slice-id`, so detection must use the marker `Range` (§9.7). |
| `call_to_action` | `default`, `shared` | Document link (§6.3 #2). |
| `resource_links` | `default` | Plain slice. |
| `promo_bar` | `default` | An `<aside>` fixed to the bottom of the viewport (fields `message`, `link`). The slice root is the bar itself, with no backdrop and no close control, so its threads never become orphaned by the visitor. Exercises the fixed geometry path and the bottom occlusion band (§9.6). |

Slice order per page:

- `/`: `nav_bar (sticky)`, `hero`, `mixed_cards`, `card_grid`, `reveal_banner`, `split_feature`, `call_to_action (shared)`, `resource_links`. Its nav links to "About" and "Promo".
- `/about`: `nav_bar`, two `card_grid` instances (to test "two slices of the same type"), `call_to_action`.
- `/promo`: `nav_bar (sticky)`, `hero`, `mixed_cards`, `card_grid`, `split_feature`, `call_to_action (shared)`, `resource_links`, `promo_bar`. A page with a `promo_bar` renders a 112 px spacer after its slice zone, outside every slice, so the end of the last slice can be scrolled above the bar.

Moving a fixed slice up or down in a simulated edit changes its place in the slice list, not on screen: the page looks the same, and only the chip number and the "Simulated edit •" dot change.

---

## 7. Prismic setup and the site

### 7.1 The site and its repository

- `apps/site` starts from `prismicio/next-instant-start` (Apache-2.0, credited in `NOTICE`), with `@prismicio/react` at 3.5.1 for the slice markers (§5.1).
- The Prismic repository is `cabf5147` (display name "Live Review Demo"); the Prismic CLI generates the domain, and `prismic.config.json` names it. Its Content API is public for the master ref, so the site fetches with no access token.
- Models change only through the Prismic CLI (`npx prismic slice …`, `npx prismic field …`, then `npx prismic push`), never by hand-editing `customtypes/` or `model.json`. `npx prismic push` and `npx prismic init` rewrite the owner's repository models and need a human.
- The published documents (`homepage`, `about`, the `try-it` CTA block) match the fixtures in `apps/site/fixtures/`. `/promo` exists in production once its model is pushed and its document published; locally and in CI it always renders from its fixture.
- A Prismic preview is configured on the repository (`/api/preview` on the production site), so an editor can open a draft on the site. The review app still shows published content.
- The site has no `/slice-simulator` route: Slice Machine is not used here, and the site's `frame-ancestors` header would refuse Prismic's frame.

### 7.2 Route resolver

```json
"routes": [
  { "type": "homepage", "path": "/" },
  { "type": "page", "path": "/:uid" }
]
```

Passed to `createClient` in `src/prismicio.ts`. It is sent with each API request so `document.url` and links resolve.

### 7.3 Slice markers: verified behaviour

From `prismic-react/src/SliceBoundary.tsx` and `SliceZone.tsx` at 3.5.1:

- `SliceZone` wraps every slice **that has an `id`** in `<SliceBoundary sliceId={slice.id}>`. Slices without ids (GraphQL) are not marked.
- `SliceBoundary` emits `<!--prismic-slice-start:<id>-->` and `<!--prismic-slice-end:<id>-->`. There is **no mode flag: markers are always emitted**, in production too.
- Markers are **client-only**. On the server, `CommentMarker` renders nothing. After hydration it renders an anchor text node, then in `useLayoutEffect` empties it and inserts a real `Comment` node right after it. **Server HTML has no markers.** The overlay therefore watches for them with a `MutationObserver`.
- Because the comments are inserted with DOM APIs next to React-owned siblings, start and end are normally siblings of the same parent. They can end up in different parents when other code moves nodes after hydration (carousels, masonry, "teleport" scripts), or with non-React SDKs or custom slice zones that server-render markers inside table markup, where the HTML parser foster-parents comments. §9.7 handles that.

### 7.4 Loading the overlay only when embedded

`src/review/ReviewBridge.tsx` (a client component in the root layout) runs once after hydration:

```ts
const embedded = window.self !== window.top
if (!embedded) return
const parentOrigin = location.ancestorOrigins?.[0] ?? originOf(document.referrer)
if (!isAllowedReviewOrigin(parentOrigin)) return   // exact origins from NEXT_PUBLIC_REVIEW_ORIGINS
const script = document.createElement("script")
script.src = `${parentOrigin}/overlay/v1.js`
script.async = true
document.head.append(script)
```

- **The allow-list is a list of exact origins** (`NEXT_PUBLIC_REVIEW_ORIGINS`, comma- or space-separated; `src/review/allowlist.ts`). There is no pattern matching: the same list feeds the `frame-ancestors` header, and a CSP cannot express a regex, so a pattern on the client would let nothing through that the browser allows. Outside production the default is `http://127.0.0.1:5173`; a production build without the variable trusts nobody. The variable is read as the literal `process.env.NEXT_PUBLIC_REVIEW_ORIGINS`, because Next.js inlines only literal references into the client bundle.
- `location.ancestorOrigins` exists in Chromium and WebKit, not in Firefox. `document.referrer` is the fallback (the default `strict-origin-when-cross-origin` keeps the origin). Both are *hints* that choose which script to load. Security is enforced again inside the overlay (§8.1).
- The site sends `Content-Security-Policy: frame-ancestors 'self' <review origins>` from `next.config.ts` `headers()`, so only the review app can frame it at all. Page `/blocked` sends `frame-ancestors 'none'`, to exercise the review app's Blocked state.
- A site with a `script-src` CSP must allow the review origin. The demo site has none.

### 7.5 Third-party widgets in the embedded preview

Slices are ordinary React components and may run any JavaScript. Page-level widgets live in the layout as code, not content. Inside a cross-origin preview iframe they misbehave:

| Widget | Problem in a cross-site iframe |
|---|---|
| Cookie banner | Covers every preview. Its consent cookie is a third-party cookie there (blocked by Safari ITP and Firefox TCP, and in Chrome depending on user settings), so it **comes back on every load**. |
| Google One Tap / sign-in popups | Blocked or degraded by third-party cookie and popup rules. Confusing for reviewers. |
| Analytics | Every editor and reviewer visit pollutes real traffic data. |
| Chat bubbles, sticky promos | Cover the overlay's pins and steal clicks. |

**The demo site includes** a `CookieBanner` (bottom sheet, "Accept / Reject", writes `lr_consent`) and a fake `track()` that `navigator.sendBeacon`s to `/api/analytics` (a no-op 204 route that logs in dev).

**Review-mode detection (`useReviewMode`)**, in order:
1. The site is framed by an allow-listed origin (the check of §7.4). The answer is synchronous on the first client render, so the banner never flashes. On the server the hook returns `false`, and the banner renders `null` until hydrated (`useSyncExternalStore` with a server snapshot, the pattern prismic-react uses for markers).
2. The overlay handshake confirms it: the overlay dispatches `live-review:connected` on `window`, and the site sets `document.documentElement.dataset.review = "connected"`. Widgets that started before detection can listen for it and tear down.
3. The root layout also checks **Draft Mode** on the server (`draftMode().isEnabled`, set by `@prismicio/next`'s preview route) and skips the widgets during previews opened outside an iframe.

In review mode the site skips the cookie banner and analytics. It never skips content-affecting code.

### 7.6 Simulated edit: showing "a pin follows its slice" without Prismic access

Visitors cannot reorder slices in the owner's repository, so the review app offers a **Simulated edit** menu (Move up, Move down, Remove, Reset to published order), labelled "Simulated edit — not saved to Prismic". It acts on the selected slice.

**The path of an edit** (ADR-003):

1. The review app writes the page's order to Liveblocks Storage: `orders: LiveMap<pageKey, string[]>`, one entry per page, so a reorder on `/` never leaks into `/about`. Reset deletes the entry. The menu is disabled until Storage has loaded.
2. Each review app posts `lr:demo-set-order` to its overlay (`null` = published order).
3. The overlay re-dispatches it as a `live-review:demo-order` DOM event. The overlay stays the **single validated entry point** for parent messages; the site trusts only same-document events.
4. The site's `DemoOrderListener` (a thin client component) calls `router.replace('?order=<ids>', { scroll: false })`, changing only the `order` parameter and keeping the rest of the page's query string. The page server component validates `searchParams.order` (ids not in the document are dropped, duplicates ignored, at most 200) and renders `<SliceZone>` in that order or subset.

The re-render happens **on the server**, so slices stay server components and the demo site stays like a real App Router site; a server re-render is also what a real ref push produces. `pageKey` is the pathname, and `lr:location` fires on pathname changes only, so the `order` parameter never changes the page a thread belongs to.

**The published order comes from the site** (ADR-007). Without `?order` the site renders the published order, so the slice list of an `lr:slices` whose `href` has no `order` parameter is the published order of that page. The review app keeps it per page key in the tab (`rememberPublished`, `apps/review/src/room/simulated-order.ts`); it still holds a slice that a simulated Remove has taken out of the DOM. From it:

- Move up, Move down and Remove start from the published order with the stored order applied.
- The "•" on the menu button means "the stored order for this page differs from the published order".
- Until a page has reported its published order, the stored order is held back from the overlay (`lr:demo-set-order` with `null`). A reloaded tab, or one whose frame loads hidden, therefore applies the order only after the capture.

Selection and orphan classification use the rendered list, not the published one.

**Alternatives not taken:** a second published document with another order (the URL and `pageKey` change, so a pin "following" across pages is not the same story, and there is no removal case); real Prismic writes with a write token (abuse risk, a secret in the demo, slow); re-ordering in a client-side slice zone (turns every slice into a client component).

### 7.7 Content source

`apps/site/src/content/index.ts` decides where page content comes from:

- `CONTENT_SOURCE=fixture` (the default): pages render from `apps/site/fixtures/*.json`, documents in Content API shape. Local runs, CI and preview deploys of the site use this, so tests never depend on a live service or on what an editor last published (ADR-006).
- `CONTENT_SOURCE=prismic`: pages are read from the repository named in `prismic.config.json`. Set for the site's Vercel **Production** environment only.

An image field in a fixture holds either a Prismic image URL or a root-relative path to a file in `apps/site/public/` (a protocol-relative `//host/…` URL is not one). The homepage hero's `interface_image` is such a file, `/live-review-two-windows.jpg`. It must show Live Review itself: Anna's and Boris's review windows, each with the other's cursor, and a numbered pin on a slice; its size and alt text live in the fixture. The Hero renders a root-relative path with `next/image`, loaded with priority, so the picture is served by the site itself with no image or CSP configuration, and a Prismic URL with `PrismicNextImage` (ADR-012). The production repository holds the same picture, uploaded to its media library.

The root layout renders `<PrismicPreview>` (the prismic.io toolbar script) only when the source is `prismic`: fixture runs load nothing from prismic.io, and previews exist only against the real repository.

### 7.8 Revalidation webhook (`POST /api/revalidate`)

A Prismic publish webhook points at the site's `/api/revalidate`, so publishes show up without a redeploy.

- Prismic sends the webhook's secret as the `secret` field of the JSON body (`null` when the webhook has none). The route compares it with `PRISMIC_WEBHOOK_SECRET` using `crypto.timingSafeEqual` on equal-length buffers. Prismic offers a shared secret, not a signature, so a constant-time compare is all there is to check. There is no header alternative.
- On a match it calls `revalidateTag('prismic', 'max')` and answers 200 `{ revalidated: true, now }`. Anything else (no body, non-JSON, a missing, non-string or wrong `secret`) is 401 `{ error: 'unauthorized' }`.
- **Fail closed:** with `PRISMIC_WEBHOOK_SECRET` unset or empty every request is 401, so publishes reach the site only on a redeploy until the owner sets the same value in the site's Vercel project and in the Prismic webhook.
- The variable is read per request and only in this route. Rotation: set the new value in Prismic and in Vercel and redeploy; publishes in between get 401 and show up at the next publish.

---

## 8. Protocol catalogue

All messages are plain objects with a `type` prefixed by `lr:`. Schemas live in `packages/protocol/src/` (`common.ts`, `from-overlay.ts`, `from-parent.ts`, re-exported by `messages.ts`) and use `zod/mini`.

### 8.1 Security rules (enforced in both directions)

**Overlay (inside the site):**
- `trustedOrigin = new URL(document.currentScript.src).origin`. The overlay trusts **exactly the origin that served it**. It is captured synchronously at script start; classic IIFE scripts have `currentScript`, module scripts do not, which is why the overlay is an IIFE.
- Accept a message only if `event.origin === trustedOrigin && event.source === window.parent`, then validate it.
- Post to the parent only with `window.parent.postMessage(msg, trustedOrigin)`. **Even `lr:ready` goes to an explicit origin.** That is stricter than prismic-toolbar, which broadcasts its data-free `ready` to `"*"` because it does not know the editor origin up front; the overlay does.
- Ignore everything until `lr:ack` arrives. Ignore a second `ack`.

**Review app (parent):**
- Accept only if `event.source === iframe.contentWindow && event.origin === SITE_ORIGIN`, then validate.
- Post with `iframe.contentWindow.postMessage(msg, SITE_ORIGIN)`. Never `"*"`.
- The review app itself cannot be framed: it sends `frame-ancestors 'none'` (§14.2), so no page can lay its own controls over "Send", "Resolve" or the Simulated edit menu.

**One validation point per direction.** Every message goes through `parseFromParent` or `parseFromOverlay`; nothing else reads `event.data`.

**Invalid or unknown messages:** an unknown `type` is ignored silently (forward compatibility). A known `type` that fails validation is dropped and counted; the counters are shown in the debug HUD, and the overlay also warns in the console once per type when it was served over plain HTTP (development). No error message is ever sent back to the sender, so a hostile frame gets no oracle. Arrays have upper bounds (pins ≤ 500, peers ≤ 20, slices ≤ 200, order ≤ 200). Strings are bounded (ids ≤ 200 chars, labels ≤ 120, URLs ≤ 2048).

### 8.2 Handshake and versioning

```
overlay                                    review app
   |  lr:ready {protocol:1, build, href}  ->  |   (within 6 s of the iframe's load, else "blocked")
   |  <- lr:ack {protocol:1, mode, uiScale}   |
   |  lr:slices {...}                     ->  |
   |  <- lr:set-pins / lr:set-peers ...       |
```

- `protocol` is a major version number. The review app supports a list (`[1]`). If `ready.protocol` is not in it, the review app sends no ack, shows the Unsupported state (§12.1) and the preview stays read-only. Adding optional fields or new message types does not bump the major. Changing or removing a field does.
- The script path is major-versioned (`/overlay/v1.js`), so a site never loads an incompatible overlay by accident.
- The handshake is a plain state machine (`apps/review/src/preview/bridge.ts`): `loading → connected | blocked | unsupported`. A 6 s timer starts when the iframe element mounts (for a `load` that never fires) and again on every `load`.
- **A `load` while already connected does not drop the connection.** `load` fires after every subresource, often after `lr:ready`, so the review app asks instead of assuming a navigation: it posts `lr:ping`. A live acked overlay answers `lr:pong` (same document); a new document answers with a fresh `lr:ready`, which is acked again; silence for 6 s means Blocked.
- After every ack the review app resends its state. This is idempotent: every `set-*` message carries the full state, not a diff. Messages sent while not connected are dropped for the same reason.
- Client-side navigations are detected by the overlay (§9.3) and reported as `lr:location`.

### 8.3 Shared types

```ts
import { z } from "zod/mini"

export const PROTOCOL = 1
const id = z.string().check(z.minLength(1), z.maxLength(200))
const label = z.string().check(z.maxLength(120))
const ratio = z.number().check(z.gte(0), z.lte(1))
const color = z.string().check(z.regex(/^#[0-9a-f]{6}$/i))
const mode = z.literal(["browse", "comment"])

export const anchorSchema = z.union([
  z.object({ kind: z.literal("slice"), sliceId: id, xRatio: ratio, yRatio: ratio }),
  z.object({ kind: z.literal("page"), xRatio: ratio, yRatio: ratio }),
])
export type Anchor = z.infer<typeof anchorSchema>

const sliceInfo = z.object({
  sliceId: id,
  sliceType: id,
  variation: z.optional(z.string().check(z.maxLength(200))),
  index: z.number().check(z.gte(0)),
  status: z.literal(["visible", "hidden", "unlocatable"]),
  positioning: z.literal(["flow", "sticky", "fixed"]),
  via: z.literal(["attribute", "markers"]),
  duplicates: z.optional(z.number().check(z.gte(1))),   // how many times the id is rendered; absent = 1
})
```

The schemas are written for the overlay's size budget. Count-like fields (`index`, `connectionId`, frame counts, `ready.protocol`) are validated as numbers with their lower bound and no integer check; enums are multi-value literals; unions are `z.union`; and a message is picked by its `type` from a map of object schemas instead of `z.discriminatedUnion`. For well-formed messages the result is identical, and the overlay bundle is about 1.1 KB gzip smaller. `z.url()` and `sliceInfo` live in the overlay → parent module, which the overlay bundle does not carry.

### 8.4 Overlay → review app

| Type | Payload | Sent when |
|---|---|---|
| `lr:ready` | `{ protocol: number ≥ 1, build: string, href: url }` | Once, when the overlay starts |
| `lr:slices` | `{ href: url, settled: boolean, slices: sliceInfo[] ≤ 200 }` | After the ack, then whenever the slice list, a status or the URL changes (once per frame at most). `settled: true` once there have been no mutations for 300 ms after `document.fonts.ready` and the window `load` event. Orphan detection waits for it. |
| `lr:location` | `{ href: url, title: string }` | The pathname changed (a client-side navigation) |
| `lr:pointer` | `{ anchor: Anchor \| null }` | The pointer's anchor changed (≤ 1 per frame). `null` when the pointer leaves the document. |
| `lr:select-slice` | `{ sliceId: id \| null }` | A click on a slice's label chip in browse mode (§9.5). |
| `lr:place-pin` | `{ anchor: Anchor, sliceType?: id, viewportWidth?: number ≥ 1 }` | A click in comment mode. `viewportWidth` is the iframe's layout width at the click. |
| `lr:pin-clicked` | `{ threadId: id }` | A click on a pin |
| `lr:shortcut` | `{ key: "c" \| "Escape" }` | The key was pressed while focus is inside the iframe, so shortcuts work wherever focus is. Not sent with Alt, Ctrl or Meta held, nor while focus is in an editable element (input, textarea, select, contenteditable): typing a "c" into a site form must not toggle comment mode. |
| `lr:pong` | `{}` | Reply to `lr:ping`; only an acked overlay answers |
| `lr:debug-stats` | `{ msPerFrame: number, frames: number, invalid: number }` | Only when the ack asked for it (`debug`): every 30 frames, and at once when an invalid message is dropped. It goes to the trusted parent only, never to the sender of a forged message. |

**Why selection is a click on the label chip** (ADR-005): slices contain links, and browsers take every modifier on a link (Alt+click downloads in Chrome and Edge, Option+click in Safari, Shift and Cmd+click open windows and tabs). A plain click stays the site's; the chip is the overlay's own element.

### 8.5 Review app → overlay

| Type | Payload | Sent when |
|---|---|---|
| `lr:ack` | `{ protocol: 1, mode, uiScale: number > 0, debug?: boolean }` | Reply to a supported `ready`. `debug` is set when the review URL has `?lr-debug=1`. |
| `lr:ping` | `{}` | The iframe fired `load` while already connected (§8.2) |
| `lr:set-mode` | `{ mode }` | The user toggles comment mode (button or `C`) |
| `lr:set-ui-scale` | `{ uiScale: number > 0 }` | The iframe is CSS-scaled to fit (§9.4), so pins keep their on-screen size |
| `lr:set-pins` | `{ pins: { threadId: id, anchor: Anchor, label, badge?: string ≤ 4, color, resolved: boolean, selected: boolean }[] ≤ 500 }` | Threads for this `pageKey` change (the full list each time). `label` is the accessible name ("Thread 1 by Anna"); `badge` is what the pin shows (author initial + thread number, e.g. `B2`). |
| `lr:set-draft-pin` | `{ draft: { anchor: Anchor, color } \| null }` | The user placed a pin and is typing, or cancelled |
| `lr:set-peers` | `{ peers: { connectionId: number, name: label, color, cursor: Anchor \| null, selectedSliceId: id \| null, stale?: boolean }[] ≤ 20 }` | Peers on the same `pageKey` change. `stale` is true while this tab is reconnecting. |
| `lr:set-selection` | `{ sliceId: id \| null, color }` | The review app's own selection and the local user's colour change, so selections made from the HUD are drawn too |
| `lr:scroll-to` | `{ target: { kind: "thread", threadId: id } \| { kind: "slice", sliceId: id } }` | A click on a thread in the sidebar or on a slice row in the HUD |
| `lr:demo-set-order` | `{ sliceIds: id[] ≤ 200 \| null }` | The stored order for this page changes (`null` = published order; §7.6) |

Types are inferred with `z.infer`. Each direction has one helper, `parseFromParent` and `parseFromOverlay`, so each side has exactly one validation point. zod objects drop unknown keys, so a message or thread metadata carrying extra fields from another version still parses.

**Bundle cost (measured):** a Vite (Rolldown) library build of a protocol-sized `zod/mini` schema set is 7.3 KB gzip. The same input through plain esbuild pulls in every zod locale and comes to 85 KB gzip, so the overlay **must** be built with Vite, and `size-limit` guards it (§14.1). The whole overlay is about 14.7 KB gzip against the 15 KB budget.

---

## 9. Slice detection and geometry

### 9.1 Detection order

For each slice id discovered on the page:

1. **Attribute:** all elements with `data-slice-id="<id>"`. Several roots with the same id are one slice (a multi-root slice that tags every root); the box is their union. This is the cheapest and most robust option, so it is preferred whenever the site provides it.
2. **Markers:** a `TreeWalker(SHOW_COMMENT)` over `document.body` pairs `prismic-slice-start:<id>` with the matching `prismic-slice-end:<id>`, with a stack, so nested or interleaved pairs still match by id. It builds a DOM `Range` (`setStartAfter(start)`, `setEndBefore(end)`), which works **across parents in document order** (§9.7). Used only for ids the attribute path did not provide.
3. **Not found:** the id is known but no trustworthy box can be computed → `status: "unlocatable"`. It is reported to the review app and shown in the debug HUD. **No box is drawn rather than a wrong one.**

Ids are discovered from the union of attribute values and marker ids, and listed in document order. The slice type comes from `data-slice-type`, or from the id's prefix when no attribute says it. Discovery runs only on a frame after a `MutationObserver` batch (`childList`, `subtree`, `characterData` on `document.body`) or an animation end; comment insertions after hydration trigger it.

### 9.2 Measuring

- **Attribute path:** the union of `el.getBoundingClientRect()` over the roots, skipping zero-area rects. No rect at all → `status: "hidden"`.
- **Range path:** the union of `range.getClientRects()`, skipping zero-area rects. `getClientRects()` returns the border boxes of the top-level selected elements and the boxes of selected text, so loose text between roots counts too. An empty union on a non-collapsed range → `hidden`; a collapsed range, or a box that fails the sanity check of §9.7 → `unlocatable`.
- **Known limit:** absolutely positioned descendants that overflow their root are not in the box.
- Results are **viewport coordinates of the iframe** (§9.4), stored per slice with `positioning` (§9.6).

### 9.3 Re-measure triggers

| Trigger | Why |
|---|---|
| `MutationObserver` (body subtree) | Slices added, removed or reordered; markers inserted after hydration; client-side navigation |
| `ResizeObserver` on every slice root + `documentElement` | Size changes without mutations (images, fonts, responsive CSS) |
| `IntersectionObserver` on every slice root | Keeps the set of on-screen slices (§9.6) |
| `scroll` (window, capture) + `resize` | Viewport coordinates change on every scroll |
| `transitionrun`/`transitionend`, `animationstart`/`animationend` on `document` (capture) | Start the animation loop, and re-classify when it ends (§9.8) |
| `load` on `document` (capture; it does not bubble but can be captured) | Late media (`img`, `iframe`, `video`) changes layout |
| `document.fonts.ready`, `document.fonts` `loadingdone` | Web fonts reflow text |
| `visibilitychange` | No frame is scheduled while the tab is hidden |
| A click in comment mode | Measured synchronously, before the hit-test (§10.1) |

All other triggers only **schedule** a measure; the measure itself runs once in the next `requestAnimationFrame`. Measuring and drawing are separate modules: a frame does all reads first (rects, `scrollX/Y`, `innerWidth/Height`, document size), then all writes, which go to the overlay's own elements only (§9.5). The overlay never writes layout to the site. Each frame also compares `location.pathname` with the last one and emits `lr:location` when it changed.

### 9.4 Coordinate spaces

| Space | Used for | Conversion |
|---|---|---|
| **Iframe viewport** (CSS px, origin at the iframe's top-left) | Everything the overlay measures and draws | Native (`getBoundingClientRect`) |
| **Slice-local ratio** `[0,1]²` | `slice` anchors | `x = (px − R.left) / R.width` |
| **Page ratio** `[0,1]²` | `page` anchors (points outside every slice) | `x = (px + scrollX) / docWidth`, `docWidth = max(documentElement.scrollWidth, body.scrollWidth)`; the same for `y` |

**Scaling:** the review app renders the iframe at a device width (Desktop 1440, Tablet 820, Mobile 390) and, if the pane is narrower, applies `transform: scale(s)` to the frame (never above 1). Inside the iframe nothing changes: the layout is still 1440 px. The review app sends `lr:set-ui-scale { uiScale: 1/s }`, and the overlay scales pins, chips and cursors by that amount so they keep their on-screen size.

### 9.5 Drawing layer and coexistence with the site

- The host is a custom element `<live-review-overlay>` appended to `document.body`, with an open shadow root (`attachShadow({ mode: "open" })`, so Playwright can pierce it) and its own `<style>`. **Site CSS cannot reach in and overlay CSS cannot leak out.** The host is `position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; contain: strict`.
- **Top layer:** the host also gets `popover="manual"` and `showPopover()` where supported. The top layer beats any `z-index` war the site can start; where the call is not supported or throws, the `z-index` alone applies. UA popover styles (`margin`, `border`, `padding`, `background`) are reset. A site modal `<dialog>` opened later goes above it, which is correct (the page is inert then).
- **`pointer-events` strategy:**
  - Browse mode: the host and layers have `none`, so the site stays fully usable (links, forms, a cookie banner if shown). Pins and slice label chips are `auto` and are the only things that take clicks. Hover detection uses a passive capture `pointermove` listener on `document`, then hit-tests against the measured rects.
  - Comment mode: a full-viewport capture `div` with `pointer-events: auto; cursor: crosshair` intercepts clicks, so clicking a link places a pin instead of navigating. The mode is applied at once, not on the next frame, so a click right after the toggle hits the capture layer. `Esc` or `C` leaves comment mode.
- **Two layers:** `flow` (highlights, pins and cursors anchored to flow slices or to the page) and `pinned` (those anchored to sticky or fixed slices), stacked `pinned` above `flow`. See §9.6 for clipping.
- **Rendering:** vanilla DOM with a keyed `Map<id, HTMLElement>` per kind (pins, peers, highlights). No framework, because of the 15 KB budget: `zod/mini` already uses about half of it.
- **Writes per frame** are `transform` and `opacity`, plus a highlight box's `width`/`height` when the slice's size changed: a box outline cannot be drawn with a transform alone without distorting its border, and size changes are rare while position changes are every frame. Positions never go through `top`/`left`. A style is written only when its value changed, so an unchanged frame writes nothing.

### 9.6 Weak spot 1: `position: fixed` / `sticky` and `transform`

**Problem.** Document coordinates (`rect + scrollY`) are wrong for fixed and sticky content, which moves with the viewport. A transform changes position without a layout change, so `ResizeObserver` stays silent. A transformed, filtered or contained ancestor turns `fixed` descendants into ordinary positioned ones. Rotation makes the bounding box bigger than the visible shape.

**Solution.**
1. **Work in viewport coordinates in a `position: fixed` layer**, and re-measure on every `scroll` frame. Fixed, sticky and normal slices are then all *drawn* correctly by construction, with no special case.
2. **Classify `positioning`** per slice, for occlusion and scroll-to, not for drawing. Walk from the slice root up to `<html>` with `getComputedStyle`:
   - `position: sticky` on the root or an ancestor → `sticky`.
   - `position: fixed` → `fixed`, **unless** an ancestor creates a containing block for fixed descendants: `transform`, `perspective`, `filter` or `backdrop-filter` not `none`; `contain` including `paint`, `layout`, `strict` or `content`; `container-type` other than `normal`; `will-change` naming `transform`, `perspective` or `filter`. Then it is `flow`.
   - The walk runs only on structural change (mutation, animation end), not per frame. A stale class is cheap: drawing is still correct, and only clipping or scroll-to may be off until the next structural event.
3. **Occlusion, one band at each edge** (ADR-009):
   - `topInset` is the bottom edge of every `sticky`/`fixed` slice touching the top of the viewport (`rect.top ≤ 1`).
   - `bottomInset` is the viewport height minus the top edge of every `fixed` slice that reaches the bottom edge (`rect.top + rect.height ≥ viewport height − 1`) and of every `sticky` slice stuck on it (`|rect.top + rect.height − viewport height| ≤ 1`). A sticky slice scrolling in from below is not stuck and does not count; a slice touching the top edge counts toward `topInset` only.
   - The `flow` layer gets one `clip-path: inset(topInset 0 bottomInset 0)`. Pins, cursors and outlines of flow slices that scroll under the sticky nav bar or under a bottom bar disappear there, as the content does. The `pinned` layer is never clipped.
   - The bands are full-width: a narrow fixed slice at an edge, or a narrow sticky slice while stuck, also hides pins beside it. One clipping path instead of one hole per covering slice keeps the overlay within its budget.
4. **Scroll-to** a pin on a `sticky`/`fixed` slice does not scroll. For flow slices and page anchors, scroll so the pin lands at 40% of the viewport height plus `topInset`.
5. **Rotation:** accept the axis-aligned bounding box from `getBoundingClientRect`. A pin on a rotated card is placed in the AABB's ratio space, which is slightly off the visible shape. `Element.getBoxQuads()` would be exact but only Firefox ships it.

**Cost.** Per scroll frame: one rect read per slice that is on screen (the `IntersectionObserver` keeps that set), plus every sticky or fixed slice and every marker-detected slice, which has no root to observe. An off-screen flow slice is not read: its last box is shifted by the scroll delta. Classification costs `getComputedStyle` on the ancestors of each slice root, only on structural changes.

**Tests.**
- Unit (Vitest browser mode): `positioning.test.ts` (sticky root; fixed root; a descendant of a sticky ancestor; fixed under a `transform`, `filter` or `contain: paint` ancestor → `flow`); `overlay.test.ts` (fixed under a transform or filter ancestor is reported `flow` and its outline matches its box while scrolling; a narrow sticky slice scrolling in from below does not clip a pin beside it, one stuck at the bottom does).
- E2E `sticky.spec.ts`: a pin on `nav_bar` stays inside the nav bar's box after 2000 px of scroll; a pin on a flow slice scrolled under the header is not visible.
- E2E `fixed.spec.ts` on `/promo`: the outline and a pin on `promo_bar` match the bar after 2000 px of scroll, and the HUD says `fixed`; a flow pin scrolled under the bar is clipped; the last slice ends above the bar at Desktop 1440 and Mobile 390; `@realtime`, presence only: Anna's cursor is inside the bar for Boris at both widths.

### 9.7 Weak spot 2: markers in different parents

**Problem.** Collecting the siblings between two markers finds nothing when the markers end up under different parents. Causes: a component with several roots inside different wrappers; table markup where the HTML parser moves comment nodes; scripts that move nodes after hydration; portals.

**Solution.**
1. Prefer `data-slice-id` on the root element(s) (§9.1 step 1).
2. Otherwise build a `Range` from after the start marker to before the end marker. A `Range` spans parents in document order, and `range.getClientRects()` returns the boxes of everything in between.
3. Sanity check: if the range's union box is taller than 3× the viewport height **and** than 80% of the document height, the markers have probably been separated by unrelated content. The slice is `unlocatable` instead of getting a page-sized box.
4. Report `via: "attribute" | "markers"` per slice in `lr:slices`, so the debug HUD shows which path each slice used.
5. **Portals** (content rendered elsewhere, e.g. a modal attached to `body`) are outside the range. Known limit: the slice box covers only the in-place part.

**Cost.** One `Range` per marker-detected slice, recreated on structural frames. `getClientRects()` on a large range costs about the same as walking its top-level children.

**Tests.**
- Unit (browser mode, `slices.test.ts`) on the pages in `tests/fixtures/harness/`: (a) a two-root fragment → the union covers both roots; (b) the start marker in one parent and the end marker in its sibling → a box covering the content between them; (c) markers moved around table rows; (d) markers enclosing a page-sized gap → `unlocatable`; (e) the attribute takes priority over markers; the same id rendered twice is counted as a duplicate; a slice with no box is `hidden` on both paths.
- E2E (`anchoring.spec.ts`): the `split_feature` highlight box contains both the `<section>` and the `<aside>` boxes, and the HUD reports `via: markers` for it.

### 9.8 Weak spot 3: animations that move a slice without events

**Problem.** CSS transitions and animations, scroll-driven animations, parallax, carousels and JS animation libraries (rAF + inline styles) move content without mutation, resize or scroll events.

**Solution.**
1. **Event-driven loop:** `transitionrun` and `animationstart` (captured on `document`) start a rAF re-measure loop. Each frame, `document.getAnimations()` is checked for running animations whose `effect.target` is inside a tracked slice. The loop stops when none remains, **or** when no tracked rect has changed for 30 consecutive frames. The second rule ends the loop for infinite animations (marquees) and for scroll-driven animations, which stay "running" and are covered by the per-scroll measure anyway. `transitionend`/`animationend` schedule one more frame with a re-classification, because an ended transform may have changed what "fixed" means.
2. **Safety net for JS-driven motion:** for slices that are *hovered, selected, pinned, holding the draft pin, or under a peer's cursor or selection*, while one of them is on screen, the tab is visible and the animation loop is not running, a frame is scheduled about every 100 ms (~10 Hz). Each frame compares rects with the previous ones; unchanged values write nothing.
3. Re-measure after `document.fonts.ready` and media `load` events (§9.3).

**Per-frame budget.** One `getBoundingClientRect` per measured slice (§9.6), no `getComputedStyle` outside structural frames, no layout writes, overlay writes as in §9.5. Target: under 1 ms of overlay script per frame on a 2020 laptop. With `?lr-debug=1` on the review URL the HUD shows the measured average (`lr:debug-stats`). Idle cost: no rAF and no timer when nothing animates and no interesting slice is on screen.

**Tests.**
- Unit (browser mode, `overlay.test.ts`): no animation frames are scheduled while the only pinned slice is off-screen and nothing animates.
- E2E (`animation.spec.ts`): place a pin on `reveal_banner`, click "Replay animation", and sample the pin's and the slice's boxes during the 700 ms; on every sample the pin is inside the slice box.

---

## 10. Anchoring algorithm

### 10.1 Creating an anchor (pin placement or cursor)

```
hit = topmost visible slice whose rect contains (x, y)
      (pinned layer first, then flow; among overlapping slices of one layer the smallest area = innermost)
if hit:
    anchor = { kind: "slice", sliceId: hit.id,
               xRatio: clamp((x - R.left) / R.width), yRatio: clamp((y - R.top) / R.height) }
else:
    anchor = { kind: "page", xRatio: (x + scrollX) / docWidth, yRatio: (y + scrollY) / docHeight }
```

Ratios are rounded to 4 decimals before sending (stable equality, smaller presence updates).

A click in comment mode measures the slices synchronously before the hit-test (`tracker.measureNow()`). A click right after a scroll would otherwise be resolved against the previous frame's rects and land on the wrong slice. It costs one extra set of rect reads per click, never per frame.

### 10.2 What a thread stores

Thread metadata (strings and numbers only, see §11.3) keeps the anchor (slice or page), the slice type for the orphan label, and the iframe's `viewportWidth` at creation. There is **one position per thread**: a slice anchor that cannot resolve is never drawn somewhere else.

### 10.3 Resolving

```
resolve(anchor, slices, settled):
  page   → point from page ratios                               → "approximate" (dashed pin)
  slice  → s = slices[anchor.sliceId]
           s.status == "visible"     → point from R and ratios, clamped into R inset by the pin radius → "drawn"
           s.status == "hidden"      → "hidden"   (no pin; sidebar "Hidden at this width")
           s.status == "unlocatable" → "unplaced" (no pin; sidebar "Can't locate on this page")
           s missing and settled     → "orphaned"
           s missing and !settled    → "pending"  (not drawn, not orphaned yet; sidebar "Locating…")
```

Resolution runs in the overlay on every frame (`resolveAnchor`, pixels) and in the review app on every `lr:slices` (`classifyAnchor`, states for the sidebar), both from `packages/protocol/src/anchor.ts`. No geometry arithmetic lives anywhere else.

### 10.4 Re-resolving on layout changes

Anchors never change on layout changes; only resolved pixels do. Every frame re-resolves the drawn pins and cursors against the new rects (O(pins), pure arithmetic).

### 10.5 Orphans

- **Detection:** a thread is orphaned when its `sliceId` is absent from a `settled` slice list for the same `pageKey`. It is a derived state, never persisted, so bringing the slice back (Reset) brings the pin back with no write.
- **UI:** an "Orphaned · slice removed" section in the sidebar, showing "was on <slice type>" from the metadata as a one-line badge, vertically centred on the thread's row of actions (the row wraps rather than overflow the sidebar). Actions: **Re-attach** (enters comment mode; the next click rewrites the thread's anchor; `Esc` or Cancel abandons it) or **Resolve**. Re-attach is offered for orphaned threads only.
- **False orphans** guarded against: slices behind Suspense or lazy loading (the `settled` gate), `display: none` at this width (`hidden`, not orphaned), threads from another page (filtered by `pageKey` before classification).

### 10.6 Edge cases

| Case | Behaviour |
|---|---|
| Slice resized (content edit, responsive) | Same ratios inside the new box. A pin on a word may drift as text reflows. **Accepted trade-off.** Text-quote anchoring (as in Hypothesis) is future work. |
| Slice moved (reorder) | Follows the slice: this is the headline feature. |
| Slice removed | Orphaned (§10.5) |
| Slice on the page but unlocatable | No pin; the thread stays in the open list with "Can't locate on this page", readable and resolvable. Scroll-to does nothing for it, as for a hidden slice. |
| Two slices of the same type | Distinct instance ids (`card_grid$…a`, `card_grid$…b`), so there is no ambiguity. Tested on `/about`. |
| Same instance id rendered twice (a site renders a zone twice, e.g. for mobile and desktop) | Roots tagged with the same `data-slice-id` are one slice (union box). Of several marker pairs with the same id the first is used. `lr:slices` carries the count in `duplicates`, and the HUD shows it as `×n`. |
| Very long pages | Viewport coordinates, so no large numbers. Only on-screen slices are measured per frame. Scroll-to works from the anchor without the pin being on screen. |
| Different viewport widths between users | Ratios are relative to the slice box at each user's width, so pins land on the same slice. Positions inside it follow the slice's responsive layout, so they are approximate. The thread records its `viewportWidth`. |
| Pin placed outside any slice (footer, layout chrome) | `page` anchor: a dashed pin, "Approximate position" in the sidebar. It does not follow reorders. |
| Fixed/sticky slice | Ratios in its stuck box. The pin travels with the header or the bar. |

### 10.7 Comparison with Prismic's toolbar (a deliberate trade-off)

prismic-toolbar stores pins as document ratios (`xRatio: clamp(event.pageX / width)` against the measured document). That approach:
- **Wins:** it needs no slice detection, works on any content including non-slice areas, never orphans, and is the same across SDKs and frameworks. There is no dependency on markers or ids being stable.
- **Loses:** pins drift when content above them changes height, when slices are reordered, and at different viewport widths. A deleted section leaves its pins on whatever now occupies the space.

Live Review picks slice anchors because review conversations are *about* slices, and it pays for that with detection code and an orphan state. Page ratios are used only for points outside every slice (`page` anchors), which is a separate case, not a fallback. A slice anchor has no page-ratio fallback (ADR-010): a stored page position would put the pin where the slice was when the thread was created, which after a reorder or an edit above is a wrong place stated as approximate — the very drift held against document ratios, brought back for exactly the case where detection already failed.

---

## 11. Liveblocks data model

### 11.1 Rooms: one per session, with a TTL

- **Id:** `lr-demo:` + 16 chars of base32 from `crypto.getRandomValues` (80 bits; unguessable, so the URL is the capability). Validated server-side against `/^lr-demo:[a-z2-7]{16}$/`; the pattern has one definition (`apps/review/src/landing/room-id.ts`).
- **Landing** (`/`): generates a room id on first render and puts it in the URL (`/?room=…`), so a refresh keeps it. The two buttons are links to `/r/<room>?as=anna` and `/r/<room>?as=boris` (`target="_blank"`). "Start a new room" regenerates the id. A visit to `/r/<room>` without `as` asks "Who are you?".
- **Why:** visitors never share a global room. That prevents abuse (spam, defacing someone else's demo) and keeps each session under the 10 simultaneous connections per room of the Free plan.
- **TTL, enforced in two places:**
  1. The auth handler refuses rooms whose `createdAt` is more than 24 h old (HTTP 410). The UI shows "This demo room expired" with "Start a new room".
  2. A daily Vercel Cron calls `/api/cleanup`, which deletes those rooms (§11.8).
- **Free-plan budget (liveblocks.io/pricing):** 500 monthly active rooms, 10 simultaneous connections per room, **200 comments per month**, and Liveblocks branding required. The quotas are counted per account, not per project. The comment cap is the real constraint (§15 item 1).

### 11.2 Auth endpoint (`POST /api/liveblocks-auth`)

A Web-standard handler `(Request) => Promise<Response>` in `apps/review/server/auth.ts`, mounted as a Vercel Function (`api/liveblocks-auth.ts`) and, in dev, by a small Vite plugin (`configureServer` middleware). That is why the review app can stay a Vite app and still need at most one `.env` value. The handler never rejects: every outcome is an HTTP status the client can map.

```
body: { room: string, as: "anna" | "boris" }   (zod-validated)
1. not POST → 405;  no usable LIVEBLOCKS_SECRET_KEY on the server → 503 { error: "no-key" }
2. invalid body, `as` or room id → 400
3. room = liveblocks.getOrCreateRoom(room, { defaultAccesses: ["room:write"], metadata: { app: "live-review" } })
4. now - room.createdAt > 24h → 410 { error: "expired" }
5. { status, body } = liveblocks.identifyUser(as, { userInfo: { name, color, avatar } })   // stable ids, so comments show the right author
6. return new Response(body, { status });  a Liveblocks failure → 502 { error: "upstream" }
```

- **ID tokens, not access tokens:** permissions live on the room (`defaultAccesses: ["room:write"]`), the Liveblocks-recommended path. The token says *who* you are, and the room says *what* anyone with the link may do.
- **The room probes first.** Before mounting anything, the room posts to the endpoint once: 200 with a token → a live Liveblocks room; 503 → local mode (§11.7); 410 → the expired screen; anything else → "Couldn't join the room" with "Try again". This is the single place that decides the room's state.
- **One auth request per room open.** `LiveblocksProvider`'s `authEndpoint` callback answers every ask with the probe's token for the first 10 s after the room mounts, then fetches on every ask. At room start the SDK asks once per scope (`room` for the WebSocket, `comments` for threads), concurrently, before its own token cache has filled; the window serves both from the one probe. Later the SDK calls back only when its cache misses (token expiry), and a reconnect reuses the SDK's cached token. Each auth call is a `getOrCreateRoom` plus an `identifyUser` and counts against the rate limit below.
- `resolveUsers` returns the static Anna/Boris info (name, colour, avatar letter).
- **Rate limiting** is not in the code (there is no database): `POST /api/liveblocks-auth` is limited in the Vercel Firewall of the review project to 10 requests per minute per IP, then 429. Each auth call can create a room, and the Free plan counts 500 active rooms a month. The TTL and the per-room thread cap (§12.1) bound the rest.

### 11.3 Shapes

```ts
declare global {
  interface Liveblocks {
    Presence: {
      pageKey: string | null            // pathname inside the iframe, e.g. "/" or "/about"
      cursor: Anchor | null             // presence is JSON, so a nested object is fine here
      selectedSliceId: string | null
      viewport: "desktop" | "tablet" | "mobile"
    }
    Storage: {
      orders: LiveMap<string, string[]> // pageKey → simulated slice order (§7.6); no entry = published order
    }
    UserMeta: { id: "anna" | "boris"; info: { name: string; color: string; avatar: string } }
    ThreadMetadata: {                   // booleans, strings and numbers only (Liveblocks constraint)
      pageKey: string
      anchorKind: "slice" | "page"
      sliceId: string                   // "" when anchorKind = "page"
      sliceType: string                 // for the orphan label
      xRatio: number
      yRatio: number
      viewportWidth: number
    }
  }
}
```

- The anchor is **flattened** in thread metadata because nested objects are not allowed there. Conversion lives next to the schema (`toThreadMetadata` / `fromThreadMetadata` in `packages/protocol`) and is tested both ways. Metadata this app did not write, or that fails the schema, is skipped; unknown keys are ignored.
- Threads are read for the whole room (`useThreads()`), merged with the snapshot of §11.6, numbered oldest first across the room, and filtered by `pageKey` in a plain module (`sections()` in `apps/review/src/room/threads.ts`), which also splits them into Open, Orphaned and Resolved.
- Create: `useCreateThread()({ body, metadata })`, the body being one paragraph of plain text. Re-attach: `useEditThreadMetadata()`. Resolve and Reopen: `useMarkThreadAsResolved` / `useMarkThreadAsUnresolved`.
- An order another client wrote into Storage is validated (an array of at most 200 ids) before use.
- `useErrorListener` handles `CREATE_THREAD_ERROR` (on the Free plan, the monthly comment cap) and shows the quota text of §12.1 in the sidebar.
- The same `ThreadsApi` interface has two implementations: Liveblocks (`live-threads.ts`) and the in-memory store of local mode (§11.7).

### 11.4 Persisted versus ephemeral

| Data | Where | Persisted |
|---|---|---|
| Threads, comments, thread metadata, resolved flag | Liveblocks Comments | Yes, until the room is deleted (≤ 24 h + cron lag) |
| Simulated slice orders, per page | Liveblocks Storage | Yes, per room |
| Cursor, selected slice, viewport, pageKey | Presence | No, gone when the connection closes |
| Comment mode, device width, selected thread, published orders per page | React state | Per tab, until reload |
| Draft comment text | React state | No |
| Threads and orders in local mode | In-memory store | Per tab, until reload |

### 11.5 Connection status UI

The mapping from `useStatus()` (`initial | connecting | connected | reconnecting | disconnected`) to what the room shows is a pure function (`connectionView` in `apps/review/src/room/presence.ts`):

| Status | What the user sees |
|---|---|
| `initial`, `connecting` | Peer avatars hidden, Send disabled |
| `connected` | Nothing extra |
| `reconnecting` | Amber bar "Reconnecting… changes will sync when you're back". The peers last seen while connected stay drawn, faded to 30% and labelled "(stale)", instead of vanishing with Liveblocks' emptied `others`. The comment **Send** button is disabled with a tooltip, which is simpler and more honest than queueing. |
| `disconnected` | Red bar "Disconnected" with a **Retry** button (`room.reconnect()`); avatars hidden, Send disabled |

- `lostConnectionTimeout` is 3 s (Liveblocks' default is 5 s), so the toast and the stale peers appear sooner. `useLostConnectionListener` shows a toast: `lost` → "Connection lost. Trying to reconnect…", `restored` → "Back online", `failed` → "Could not reconnect. Reload the page."
- **Room errors that end the session** (ADR-008). A `ROOM_CONNECTION_ERROR` with code 4005 (the 11th connection) → "This room is full (10 people). Start a new room." Code −1 is the SDK giving up for good, most often because the `authEndpoint` refused a re-auth; the error carries the reason only as free text, which is not an interface, so the review app asks `POST /api/liveblocks-auth` for the room: 410 → the expired screen; any other answer (200 after a network blip, 5xx, no network) → no failure screen, and the red "Disconnected" bar with Retry stays. A room that expires while open therefore shows "This demo room expired" when the SDK next re-auths.
- The iframe link is separate from the Liveblocks connection: when the overlay sends `ready` again (a reload or a full navigation), the review app re-acks and resends its state without a message to the user. No answer within 6 s of an iframe `load` gives the Blocked state (§8.2, §12.1).

### 11.6 Thread snapshot (`GET /api/threads`)

**Why it exists** (ADR-011). Open tabs receive new threads over the socket at once, but a freshly loaded tab depends on the SDK's thread list, and that list can miss a thread created seconds before the load:

- The client thread-list endpoint is eventually consistent. With `@liveblocks/*` 3.25.2 it missed a just-created thread in 7 of 9 observations; in one timed sample it listed the thread 12.8 s after the comment, the server REST API after 1.8 s.
- `useThreads` makes one full list read when it mounts. Later reads are deltas, every 5 minutes or on window focus, visibility or `online` when the last read is older than 5 s; both intervals are constants of the SDK, not options. A delta filters on a timestamp of the thread, so a thread the first read missed is not returned by a delta while it stays unchanged. Socket events for a thread the SDK does not hold are dropped, except a new comment.
- So an unchanged thread that the first read missed comes in only with a reload or a new comment in it. In 5 of 5 trials a tab reloaded right after it had shown the thread over the socket did not list it within 60 s.

These figures are this project's own measurement, not a documented Liveblocks guarantee.

**The endpoint** (`apps/review/server/threads.ts`): `GET /api/threads?room=<id>` reads the room's threads through the server-side REST API. Non-GET → 405; no key → 503 `no-key`; an invalid room id → 400; a room older than the TTL → 410; a Liveblocks failure → 502; otherwise 200 `{ data }` with `cache-control: no-store`. It needs the room id and nothing else, and it is not rate-limited.

**In the browser** (`live-threads.ts`, `snapshot-refresh.ts`):

- The room reads the snapshot once at load and merges it with the SDK's list; SDK threads win, so their edits and resolves show at once. Each snapshot thread is validated and a malformed one is skipped.
- **Refresh rule:** while the tab holds a snapshot-only thread it re-reads the snapshot every 4 s. A tick while `document.visibilityState` is `hidden` reads nothing, and a tab that becomes visible reads at the next tick. A tab without a snapshot-only thread makes no read after the load's.
- **Writes:** Resolve, Reopen and Re-attach on an SDK thread use the hooks. On a snapshot-only thread, whose optimistic update the SDK skips, they use the room's calls (`room.markThreadAsResolved`, `markThreadAsUnresolved`, `editThreadMetadata`); once the call resolves, the tab patches the thread in its snapshot (a Re-attach with the complete metadata it sent). A snapshot read started before the patch is dropped; a failed call changes nothing.
- **A failed read** (a non-OK answer, a network error) keeps the last snapshot, so its threads stay and the re-reads go on.

A snapshot-only thread therefore keeps updating until a reload or a new comment in it moves it into the SDK: another user's Resolve shows within one tick plus a read, and the tab's own Resolve and Reopen as soon as the call returns. The REST API is assumed to be read-after-write consistent. Cost: about 900 reads an hour per visible tab holding such a thread, each two Liveblocks REST calls (`getRoom`, `getThreads`).

### 11.7 Local mode (no Liveblocks key)

When the auth probe answers 503 `no-key`, the room runs in **local mode**, so a machine without a key, and CI on a fork, still get a working, testable room:

- Threads and simulated orders live in an in-memory store in this tab, behind the same `ThreadsApi` as the Liveblocks store. The whole anchoring story (pin follows, orphan, reset, re-attach) works in one tab.
- There is no presence. What the tab would have published goes to a local sink that only the debug HUD reads.
- The top bar shows "Local mode — presence and shared comments need a Liveblocks key" (on one line, cut when the bar is short of room; its `title` holds the full text and names `LIVEBLOCKS_SECRET_KEY` in `.env`, §12.1), and the composer says "Comments stay in this tab: sharing needs a Liveblocks key". A live room shows neither.
- The server treats a missing key, the `.env.example` placeholder, a key that is not a secret (`sk_…`) key, and a key the SDK refuses as "no key".

### 11.8 Cleanup cron (`GET /api/cleanup`)

The second place the 24 h TTL is enforced (`apps/review/server/cleanup.ts`, mounted by `api/cleanup.ts`). Vercel Cron calls it once a day (`vercel.json`, 04:00 UTC) with `Authorization: Bearer <CRON_SECRET>`.

- Checks run in this order: non-GET → 405; auth → 401; no `LIVEBLOCKS_SECRET_KEY` → 503 `no-key`. A 401 makes no Liveblocks call.
- **Fail closed:** an unset `CRON_SECRET` yields 401, the same as a missing or wrong header, so the cron can never run unauthenticated. The header is compared in constant time (`crypto.timingSafeEqual`).
- It pages through `getRooms({ query: 'roomId^"lr-demo:"' })`, 100 rooms a page. The query is a filter; the room-id pattern of §11.1 is re-checked on every returned room and is the proof. The age test is the same strict `>` as the auth handler's 410, so a room exactly 24 h old is kept by both.
- The response is 200 `{ scanned, deleted, kept, failed }`, so a cron log shows what the sweep did. A `deleteRoom` rejection on one room is counted under `failed` and logged; the sweep continues and still answers 200, because failing loudly on one stubborn room would leave the rest expired. Only a `getRooms` rejection fails the sweep (502 `upstream`).
- Rooms are deleted while paging, which relies on `startingAfter` being a keyset cursor. If it were positional, a room could be skipped; the next day's sweep would catch it, and the auth handler refuses it meanwhile.
- The handler is not mounted in the Vite dev server: it runs only as the Vercel function (and under `pnpm e2e:build`).

---

## 12. UI

### 12.1 Review app

**Landing (`/`):** the product name; directly under it one plain-language sentence, "Review a live website together: see each other's cursors and leave comments that stay attached to the section they are about, even when the page changes."; below that, as smaller secondary text, the technical line "Slice-anchored comments and live presence on a real headless-CMS site, inside a cross-origin review app."; **Open as Anna** and **Open as Boris** (each opens a new tab into the same fresh room), **Start a new room**, the room id, a "How it works" link to the README, and a note that the comment quota is shared by all visitors.

**Room (`/r/:room?as=`):** a top bar with the room id, **Share room** (copies the room link without `as`), the local-mode note when it applies, peer avatars, the device switcher (Desktop 1440 / Tablet 820 / Mobile 390), the **Comment mode** toggle (`C`), the **Simulated edit** menu (§7.6) and the current user. In the centre, the iframe pane. On the right, a sidebar titled with the page key: open threads, "Orphaned · slice removed", "Resolved · n" (collapsed), and the composer once a pin is placed. Clicking a thread selects it and scrolls the site to its pin.

**Scrolling:** the pane itself never scrolls; only the site inside the iframe does. The frame is scaled to fit the pane (§9.4), so the pane has no scrollbar of its own and a script cannot scroll it. The page does not scroll either in a window at least 760 px wide: the top bar shrinks. First the local-mode note (§11.7): it takes only the room the other items leave, stays on one line inside the bar and is cut with an ellipsis, down to "L…"; its `title` holds the full text. Then the controls wrap their labels. The room id shrinks least of the top bar's items, with an ellipsis, and in a window 1024 px or wider not at all, so there it stays whole. Its `title` holds the full id, so a cut id is readable on hover. That bound holds in local mode and in a live room with up to four other people; it depends on the font, and its margin with the macOS font and with DejaVu Sans (the Linux CI font) is measured in ADR-013. A narrower window can still widen the page (README, Known limits). A message over the frame (Loading, Blocked, Unsupported) is a card; when the window is too short for it, the card scrolls inside itself (wheel over the card, or focus moving to its link). Only the card takes the pointer: around it the site behind stays usable, even in Blocked when the site rendered (a CSP that blocks the overlay, an origin outside the allow-list).

**Keyboard:** `C` toggles comment mode. `Esc` returns to browse mode, clears the selection and abandons a pending Re-attach. Both work with focus in either frame (the overlay reports them as `lr:shortcut`), and both are ignored while focus is in an editable element or a modifier key is held.

**Thread cap:** a room holds at most 10 threads, counted across its pages. At the cap the composer shows "This demo room has reached its 10 threads" instead of a text box.

Review-app state logic (the handshake and its 6 s timeout, the protocol version gate, orphan/hidden/pending classification, pin and peer lists, the connection-state mapping) lives in plain TypeScript modules with unit tests; components stay thin.

| State | Trigger | What the user sees |
|---|---|---|
| Who are you? | `/r/<room>` without a valid `as` | "Who are you?" with the two Open links |
| Joining | The auth probe is in flight | "Joining the room…" |
| Local mode | Auth 503 `no-key` | The room, with the local-mode note (§11.7) |
| Loading | Before `ready` | "Connecting to the site…" over the frame |
| **Blocked** | No `ready` within 6 s of `load`, or `load` never fires | "The site can't be reviewed here." The cause cannot be read across origins, so the message lists the likely ones: the site sends `X-Frame-Options` or `frame-ancestors` that exclude this origin, the overlay script is blocked by the site's CSP, or this origin is not in the site's allow-list. Plus a link to open the site in a new tab. |
| Unsupported overlay | `ready.protocol` not supported | "Overlay v2 isn't supported by this review app — reload" |
| Not connected yet | The sidebar before the handshake | "Threads appear once the site is connected." |
| Empty | Connected, no threads for this page | "No comments on this page. Press C and click a slice." |
| Offline / reconnecting | §11.5 | Bars, stale peers, disabled Send, toasts |
| Expired room | Auth 410, at the probe or at a later re-auth (§11.5) | "This demo room expired" + "Start a new room" |
| Room full | Liveblocks refuses the 11th connection (4005) | "This room is full (10 people). Start a new room." |
| Couldn't join | Any other failed probe | "Couldn't join the room" + "Try again" and "Start a new room" |
| Comment quota reached | `CREATE_THREAD_ERROR` | "The demo's monthly comment quota is used up; presence still works", in the sidebar |
| Thread cap reached | 10 threads in the room | The composer's cap message |

### 12.2 Overlay

| Element | Look | Notes |
|---|---|---|
| Hover highlight | 1 px outline in the local user's colour + a label chip (`Mixed cards · 3`: type and position) | Browse mode, hit-tested. The chip is a button: clicking it selects the slice. It stays inside the viewport and below the sticky inset. |
| Selected slice | 2 px outline + chip | Set by the label chip, or from the HUD (below). Drives the Simulated edit menu and is published as presence. |
| Peer selection | 2 px dashed outline in the peer's colour + a chip with the peer's name | From `selectedSliceId` |
| Peer cursor | Arrow + name chip in the peer's colour | 30% opacity and "(stale)" while reconnecting. Not drawn when its anchor is hidden, unplaced, orphaned or pending. |
| Pin | 28 px badge with the author's initial and the thread number | Resolved = grey. A `page` anchor = dashed border. Selected = a ring. A button with the thread's accessible name. |
| Draft pin | Pulsing pin in the local colour | Until sent or cancelled |
| Comment-mode cursor | Crosshair + a "Click to comment" hint chip next to the pointer | Capture layer |

**Debug HUD** (review app, `?lr-debug=1`, off by default): the bridge state, the collaboration mode and status, `settled`, the invalid-message counters of both sides, ms/frame, the current URL, and one row per slice with its index, type, variation, duplicate count, `via`, `status` and `positioning`. Each row has a button "Select <type>" that selects the slice (`lr:set-selection`) and scrolls to it (`lr:scroll-to`): the sidebar lists threads, not slices, so this is the review app's way to select a slice from outside the frame. In local mode the HUD also shows the last cursor the tab would have published.

### 12.3 Coexistence with site widgets

- **Cookie banner:** skipped in review mode (§7.5). If a customer site shows one anyway, the overlay stays above it (top layer). The banner stays clickable in browse mode because the overlay has `pointer-events: none`.
- **Sticky header and bottom bar:** pins, cursors and outlines of flow slices under them are clipped (§9.6). The header's and the bar's own pins stay visible.
- **Site modals:** a top-layer `<dialog>` opened by the site goes above the overlay. That is intended.
- **Chat bubbles or fixed promos that are not slices:** they can cover pins. The overlay draws above them, so pins stay clickable, but it cannot move the widget. Known limit.

---

## 13. Testing

Tests carry the spec section they prove in their name, e.g. `it('[spec 9.6] fixed under a transform ancestor is classified as flow')`, so a requirement can be traced to its test without a second list. Tests assert what a user would see: a pin box inside a slice box, text in the sidebar, the HUD counter. `expect.requireAssertions` is on in every Vitest config. The strategy is ADR-004.

### 13.1 Unit (Vitest)

Unit tests exist only for edge cases end-to-end tests cannot reach.

- `packages/protocol` (Node): every message schema accepts a valid fixture and rejects a wrong type, an out-of-range ratio, an oversized array, an over-long id; unknown types → `parseFrom*` returns `undefined`; the `toThreadMetadata`/`fromThreadMetadata` round-trip; `resolveAnchor` and `classifyAnchor` for every state in §10.3; hit-test priority (pinned over flow, innermost wins); clamping.
- `packages/overlay` (**Vitest browser mode, Playwright provider, Chromium**): detection order and the harness cases of §9.7; positioning classification and the occlusion bands (§9.6); the handshake and origin checks; pins, highlights, peers and comment-mode clicks; idle cost (§9.8). Anything that measures layout (`getBoundingClientRect`, `getClientRects`, `getComputedStyle`) is tested in a real browser, never in jsdom, which returns zero rects.
- `apps/review` (**review logic**, Node/jsdom): the bridge state machine and its 6 s timeout, the protocol version gate, thread sections and pin lists, peer mapping and the connection-state mapping, the auth client (token reuse, room errors), simulated-order math, the snapshot merge and refresh, device scaling; and the three server handlers with a fake Liveblocks client.
- `apps/site` (Node): the allow-list, the `?order` parsing, the revalidate route.

`pnpm coverage` reports v8 coverage per package.

### 13.2 End-to-end (Playwright)

`playwright.config.ts` starts two web servers: the site on `http://localhost:3000` and the review app on `http://127.0.0.1:5173` (cross-site, §5.3). **Chromium is the only browser the suite runs**; Firefox and Safari are not covered (§15 item 11). The viewport is 1800×1000, so the Desktop 1440 frame sits next to the 340 px sidebar at scale 1 and geometry assertions exercise the unscaled layout a reviewer sees; a spec asserts the effective size, and the device-switcher spec covers the scaled case on purpose.

| Spec | Asserts (visible outcomes) |
|---|---|
| `site.spec.ts` | The homepage renders its 8 slices in the published order, with `data-slice-id` on every root but `split_feature`; after hydration the DOM holds a marker pair per slice; `/about` has two `card_grid` slices with distinct ids; `?order=` re-renders on the server; the homepage hero's picture is loaded from the site itself, at top level and framed in a room, with no request for the starter's image (§7.7) |
| `landing.spec.ts` | The landing shows the plain-language sentence first and the technical line below it in smaller text (§12.1) |
| `review-mode.spec.ts` | At top level the site shows the cookie banner and sends the analytics beacon; embedded: no banner, no beacon, the overlay loaded from the parent origin; `frame-ancestors` names the review origin on `/` and `'none'` on `/blocked` |
| `security.spec.ts` | A foreign parent framing the site gets no overlay; forged `lr:ack` + `lr:set-pins` from a foreign frame draw nothing while the real parent still works; an invalid payload from the real parent draws nothing and the HUD counts it; `@build`: a foreign page cannot frame the review app |
| `review-states.spec.ts` | Connecting → connected with a HUD row per slice; a HUD row selects its slice; Blocked, and in a 1440×240 window its card scrolls inside itself (heading readable at rest; a wheel over the pane outside the card reaches the frame and leaves the card alone; the link is reached by the wheel over the card and by focus); Unsupported protocol; the pane never scrolls: at 1440×900, 900×700 and 760×700 on all three devices the pane has no overflow and refuses a script scroll, the page is the window's size, and the frame fits the pane, centred; in local mode an ordinary and the widest room id are whole, to the sub-pixel, at 1440, 1280 and 1024 with the page at window size, and the heading's `title` is the full id (§12.1); in local mode the note stays on one line inside the top bar, clipped with an ellipsis that has room to be drawn (its content box at least as wide as "…" in its font), at 1440, 1280, 1024, 900 and 760 with both ids, its `title` starts with its full text, and at 1920 it is whole and the controls end at the bar's right padding (§12.1); the device switcher scales the frame and the pin keeps its on-screen size; local mode says so; an expired room; `@dev`: a synthetic peer reaches the overlay and the pointer is published as presence |
| `anchoring.spec.ts` | Local mode: after Move up the pin is inside Mixed cards, now above Hero; Remove orphans it, with the "was on Mixed cards" badge on one line, shorter than Re-attach and centred on it, and the action row inside the sidebar (§10.5); Reset brings it back. §9.7 on `split_feature`. `C`/`Esc`, except while typing in the composer |
| `comments-local.spec.ts` | The 10th thread fills the room: the composer says so |
| `simulated-edit.spec.ts` | The "•" after Move up and after Remove, once the site has re-rendered; Move down back and Reset drop it; `@realtime`: the dot and the order survive a reload and a tab opened later, both with frames that load hidden |
| `navigation.spec.ts` | A navigation inside the iframe switches the sidebar's page with no false orphan; a simulated edit on `/` does not leak into `/about`; a previewed page keeps its own query string across a reconnect |
| `sticky.spec.ts`, `fixed.spec.ts` | §9.6 |
| `animation.spec.ts` | §9.8 |
| `collaboration.spec.ts` `@realtime` | Two contexts (Anna, Boris): Anna hovers Mixed cards → Boris sees an "Anna" cursor inside the Mixed cards box, also at Mobile 390; Anna's chip selection → a dashed outline with an "Anna" chip for Boris; Boris offline → Reconnecting bar, stale peers, Send disabled; online → "Back online" |
| `comments.spec.ts` `@realtime` | Anna comments on Mixed cards and Boris sees it; Move up, Remove, Re-attach and Reset are shared; a comment survives a reload and Resolve is shared |
| `snapshot-refresh.spec.ts` `@realtime` | A thread Boris knows only from the snapshot shows Anna's Resolve and his own Resolve and Reopen; the snapshot is re-read at most every 4 s and never while the tab is hidden |
| `functions.spec.ts` `@build` | Every function in `apps/review/api/` loads and answers with its own status |
| `guard.spec.ts` | The key-free guard itself: a stray request to `liveblocks.io` fails the test |

### 13.3 Secrets in CI

- **Key-free specs** open the real review app in local mode. `tests/e2e/fixtures.ts`, from which every spec imports `test` (a lint rule enforces it), answers the auth probe 503 and aborts and counts every request to `liveblocks.io`; a test that reached Liveblocks fails in teardown. So a key on the dev server cannot make a key-free spec create rooms or comments. These specs run on every PR, including from forks, with no secrets.
- **Dev-only test seam:** `?lr-fake-peer=<slice type>` on a room URL adds a synthetic peer "Anna" whose cursor and selection sit on that slice (`import.meta.env.DEV` only, compiled out of the production bundle). With the HUD's local presence line it proves the peers → `lr:set-peers` → overlay path and the pointer → presence path without a key. Specs that use it are tagged `@dev`.
- **`@realtime` specs** need `LIVEBLOCKS_SECRET_KEY`. `playwright.config.ts` loads the repository-root `.env` (shell values win) and skips them when the key is absent. In CI they run on pushes to `main` and on PRs from the same repository (secrets are not exposed to forks), never on a schedule: they use a separate CI Liveblocks project, but the Free plan counts comments per account, so that project shares the demo's quota. Each test creates its own room and deletes it afterwards, and a spec that creates comments creates at most 3 per run.
- **Secrets in the repository:** only `LIVEBLOCKS_SECRET_KEY`, `CRON_SECRET` and `PRISMIC_WEBHOOK_SECRET`. The first two are read only in `apps/review/server/` and `apps/review/api/`, plus `playwright.config.ts` and `tests/e2e/` for the `@realtime` gate and the suite's own room cleanup. `PRISMIC_WEBHOOK_SECRET` is a deployment secret of the site, read only in its revalidate route; no test or CI job needs its real value. Nothing under `packages/*` reads a secret.
- **Prismic:** tests render fixtures (§7.7), never the live repository.

### 13.4 Production-build run (`pnpm e2e:build`)

Dev servers hide a class of faults: Vite resolves extensionless relative imports that Node's ESM loader on Vercel refuses in a `"type": "module"` package, and a dev default can mask a `NEXT_PUBLIC_*` variable that Next.js did not inline. `pnpm e2e:build` therefore runs the key-free specs against production builds, on ports 3100 and 4173 so it runs beside `pnpm dev`:

- the site from `next build` + `next start` with `NEXT_PUBLIC_REVIEW_ORIGINS` set;
- the review app from `vite build`, served by `scripts/serve-review-build.mjs`: static files with the rewrites of `vercel.json`, and each `api/` module transpiled on its own and loaded with Node's ESM loader, as Vercel runs it. A function that fails to load answers 500.
- Of the headers in `vercel.json` the script applies only the `frame-ancestors` directive of the CSP, on every response; the rest of that CSP names the production site and would not match a local one.

Specs tagged `@build` run only here (`functions.spec.ts`, the review-app framing test). Specs tagged `@dev` never run here. No key reaches the functions, so `@realtime` specs do not run here either.

---

## 14. CI/CD

### 14.1 GitHub Actions (`.github/workflows/ci.yml`)

Runs on pull requests and on pushes to `main`, with `permissions: contents: read` and a concurrency group per ref with `cancel-in-progress`. There is no schedule trigger. Every job checks out, sets up pnpm and Node 24 with the pnpm cache, and runs `pnpm install --frozen-lockfile`; the Playwright report is uploaded when an e2e job fails.

| Job | Steps |
|---|---|
| `check` | Install Chromium (for the overlay's browser-mode unit tests) → `pnpm check` |
| `size` | `pnpm size`: builds the overlay and runs `size-limit` against `.size-limit.json` (`apps/review/dist/overlay/v1.js` ≤ 15 KB gzip). `size-limit` needs no token. |
| `e2e` | Install Chromium → `pnpm e2e --grep-invert "@realtime\|@build"` (no key in this job) |
| `e2e-build` | Install Chromium → `pnpm e2e:build` (§13.4) |
| `e2e-realtime` | Only for pushes and same-repository PRs. `pnpm e2e --grep @realtime` with `LIVEBLOCKS_SECRET_KEY` from the `LIVEBLOCKS_SECRET_KEY_CI` secret; the step is skipped when the secret is empty. |

### 14.2 Vercel

- **Two Vercel projects from one repository:** `live-review-site` (Root Directory `apps/site`, Next.js) and `live-review-demo` (Root Directory `apps/review`, Vite, with `api/` as Vercel Functions). Different `*.vercel.app` subdomains are cross-site, which is the point. Both set `ENABLE_EXPERIMENTAL_COREPACK=1`, so the build uses the pnpm version in `packageManager`.
- **Env (production):**
  - site: `NEXT_PUBLIC_REVIEW_ORIGINS=https://live-review-demo.vercel.app`, `CONTENT_SOURCE=prismic` (Production environment only), `PRISMIC_WEBHOOK_SECRET`;
  - review: `LIVEBLOCKS_SECRET_KEY`, `SITE_ORIGIN=https://live-review-site.vercel.app` (the one name for the site's origin, baked in at build time), `CRON_SECRET`.
- **Preview deploys:** a preview deploy of the review app has an origin the site's exact allow-list does not name, so it cannot frame the production site. Changes are checked locally and by `pnpm e2e:build` instead. Preview deploys of the site render fixtures.
- **Headers:**
  - review app, every path: `Content-Security-Policy: default-src 'self'; frame-src <site origin>; connect-src 'self' https://*.liveblocks.io wss://*.liveblocks.io; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`. `frame-ancestors 'none'` rather than `'self'`: nothing in the app frames itself, and the app runs only at the top level, where it frames the site. The Vite dev server sends no CSP, so `pnpm e2e` cannot see the header; `pnpm e2e:build` and the smoke can.
  - `/overlay/v1.js`: `Cache-Control: public, max-age=300` (a mutable path; a short cache so fixes roll out within minutes);
  - site: `frame-ancestors` (§7.4).
- **Rewrite:** `/r/:room` → `/index.html` (the room route of the single-page app).
- **Cron:** `vercel.json` → `{ "crons": [{ "path": "/api/cleanup", "schedule": "0 4 * * *" }] }` (§11.8).
- **Firewall:** the rate limit on `POST /api/liveblocks-auth` (§11.2) is configured in the Vercel project, not in this repository.
- **Prismic webhook** → the site's `/api/revalidate` (§7.8).

### 14.3 Nightly production smoke (`.github/workflows/smoke.yml`)

The only scheduled workflow. `pnpm smoke` (`playwright.smoke.config.ts`, `tests/smoke/production.spec.ts`) checks the deployed demo read-only, with no servers and no secrets, nightly (03:30 UTC) and on demand, in its own concurrency group so a push to `main` never cancels it; traces are uploaded on failure.

- A fresh room reaches `bridge: connected` and `collab: live` with eight settled slices and no local-mode note, and the frame shows the site under test.
- Opening the room makes exactly one `POST /api/liveblocks-auth` (§11.2).
- The review app's `frame-src` names the site, and the site's `frame-ancestors` names the review app.
- The review app sends `frame-ancestors 'none'` on `/` and on a room URL.

It creates one room and no comment. A red run is how a missing or refused key (the demo would silently fall back to local mode), a spent rooms quota or a broken deploy reaches the owner. The comments quota is not visible to a read-only check.

---

## 15. Risks and limits

| # | Risk or limit | How it is handled |
|---|---|---|
| 1 | **Liveblocks Free allows 200 comments a month**, counted per account and shared by every public visitor and by the `@realtime` tests. One busy day could exhaust it. | A room is capped at 10 threads in the UI; the quota-error state says what happened and presence keeps working; a `@realtime` spec creates at most 3 comments per run, and those specs never run on a schedule. |
| 2 | The Free plan requires Liveblocks branding. | Accepted: nothing hides a badge, and the README credits Liveblocks. |
| 3 | Slice instance ids are assumed to stay stable when an editor reorders or republishes slices. The id shape is verified; stability across publishes is not. | If an id changed, its threads would become orphaned and could be re-attached; within a session anchors still resolve. |
| 4 | The overlay uses about 14.7 of its 15 KB budget, which leaves little room for new overlay features. | `pnpm size` fails the build over budget; raising the limit or adding a dependency is a human decision with an ADR (§5.4). |
| 5 | Top-layer popover quirks on some sites (UA styles, interaction with site dialogs). | UA styles are reset; where `showPopover()` is missing or throws, the overlay falls back to `z-index: 2147483647`. |
| 6 | Hosting on `*.vercel.app` gives two cross-site origins for free. A custom domain would need two registrable domains to stay cross-site. | The demo stays on `*.vercel.app`. |
| 7 | The cleanup cron runs once a day, and one sweep can skip a room (§11.8). | The TTL is enforced in the auth handler regardless; the cron only frees storage. |
| 8 | The thread snapshot works around measured SDK behaviour that a later `@liveblocks/*` version may change (§11.6). It costs about 900 `/api/threads` reads an hour per visible tab holding a snapshot-only thread, and another tab can show such a thread's change a few seconds late. | The refresh runs only while such a thread exists and the tab is visible; `snapshot-refresh.spec.ts` covers the behaviour; the reasoning and figures are in ADR-011. |
| 9 | After the daily cleanup has deleted an expired room, its old link creates a new, empty room under the same id instead of showing the expired screen (`getOrCreateRoom` answers 200). | Accepted for a demo: the room is empty and has its own fresh TTL. |
| 10 | There is no real authentication: the room URL is the capability. The auth rate limit lives in the Vercel Firewall, not in the code, and `GET /api/threads` is not rate-limited. | Room ids carry 80 bits; rooms expire after 24 h; reading a room's threads needs its id. |
| 11 | The test suite runs in Chromium only. Firefox (no `location.ancestorOrigins`, so the referrer decides which script to load) and Safari are not covered. | Stated as a known limit; the security checks inside the overlay (§8.1) do not depend on either hint. |
| 12 | A preview deploy of the review app cannot frame the production site (§14.2). | `pnpm e2e:build` exercises production builds of both apps together. |
| 13 | Geometry limits: portals render outside the slice box; rotated content uses its axis-aligned box; text reflow moves a pin inside its slice; JS-driven motion on a slice nobody is watching is picked up at the next event; the occlusion bands are full-width. | Each is described where it arises (§9.2, §9.6–§9.8, §10.6). |
| 14 | The review app cannot control a customer's widgets (chat bubbles, consent managers that ignore review mode), and a site with a `script-src` CSP must allow the review origin. | The overlay stays above widgets (§12.3); the Blocked state names the CSP as a likely cause (§12.1). |

---

## 16. Future work: AI reviewer (not in this demo)

A Liveblocks webhook (`threadCreated`, `commentCreated`, or a custom "page published" trigger from a Prismic webhook) → an SST-deployed Lambda that verifies the signature with `WebhookHandler` and enqueues to SQS → a LangGraph agent that loads the page at a given **ref**, its slices and the existing threads, and writes findings with `liveblocks.createThread({ roomId, data: { comment, metadata: { …anchor, source: "ai", fingerprint } } })` as a bot user. A Postgres table `ai_findings(room_id, ref, slice_id, rule, fingerprint unique)` dedups across re-runs and refs, and lets resolved findings stay resolved. The anchor format and `ThreadMetadata` above already fit: an AI comment is just a thread whose metadata says `source: "ai"`.

---

## 17. References

- **prismicio/prismic-toolbar** (v5.0.0, Apache-2.0; ideas only, no code copied): `AGENTS.md` (smallest change, native APIs, assert what users see); `src/embedded-preview/message-protocol.ts` (zod/mini schemas, `ready`/`ack`, ratio pins); `src/embedded-preview.ts` (origin allow-list, `event.source` check, `ready` posted to `"*"`); `embedded-push.ts` (`set-ref` with `reload: false`); `overlay/slice-overlay-geometry.ts` (marker TreeWalker, sibling-only collection, document coordinates); `overlay/comment-overlay-geometry.ts` (document-ratio pins); `tests/page-builder.spec.ts` (the foreign-origin test pattern).
- **prismicio/prismic-react** (v3.5.1): `src/SliceBoundary.tsx`, `src/SliceZone.tsx` (client-only comment markers, always on, only for slices with an `id`); `CHANGELOG.md` 3.5.0 (#270) and 3.5.1 (#275).
- **prismicio/next-instant-start**: the site's starting point (routes, `src/slices/*` with `data-slice-type` and `data-slice-variation`, `src/prismicio.ts`, the preview routes).
- **prismicio/skills**: `skills/prismic/SKILL.md` (use `npx prismic`; MCP for content).
- **Prismic docs** (`prismic.io/docs`): `fields/repeatable-group`, `slices`, `fields/select`, `fields/content-relationship`, `content-modeling`, `routes`, `content-api`, `previews`, `nextjs`, `technical-reference/prismicio-next/v3`, `webhooks`.
- **Liveblocks docs** (`liveblocks.io/docs`): `api-reference/liveblocks-react` (presence, status, threads and error hooks; thread metadata "can only contain booleans, strings, and numbers"), `api-reference/liveblocks-node` (`identifyUser`, `getOrCreateRoom`, `getRooms`, `getThreads`, `deleteRoom`, `WebhookHandler`), `api-reference/rest-api-endpoints`, `platform/webhooks`, `/pricing` (Free plan limits).
- **Vercel docs**: `cron-jobs/usage-and-pricing` (Hobby: once per day, ±59 min).
- **Own measurements**: zod 4.6.7 `zod/mini`, a protocol-sized schema set: Vite library build 7.3 KB gzip, esbuild bundle 85 KB gzip (all locales included). The thread-list measurements of §11.6 are recorded in ADR-011.
