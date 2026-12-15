# Feature map

What a person sees and can do, screen by screen, with a **status**: `built` or `planned`. Agents resolve instructions against this map ("the orphan section", "the device switcher"). If something named in a task is not here, or is `planned`, it does not exist yet: say so instead of guessing. A change to anything user-visible updates this file in the same run, and moves rows from `planned` to `built`.

Locators are what Playwright and the browser tools should use: role and accessible name first, then `data-testid`. Overlay elements live in the open shadow root of `<live-review-overlay>` inside the site iframe; Playwright pierces it by default.

## Running it

| App    | Dev URL               | Start                                                                          |
| ------ | --------------------- | ------------------------------------------------------------------------------ |
| Site   | http://localhost:3000 | `pnpm dev`, or `.claude/launch.json` → `site` (`SITE_PORT=3001` if 3000 is taken; then `SITE_ORIGIN=http://localhost:3001` for the review app) |
| Review | http://127.0.0.1:5173 | `pnpm dev`, or `.claude/launch.json` → `review` (needs `site`; frames it)      |

Without `.env` the room runs in **local mode** (SPEC §11.7): threads and the simulated order local to the tab, no presence, a note in the top bar and in the composer. With `LIVEBLOCKS_SECRET_KEY` in the repository-root `.env` the room is live: presence, threads, pins, resolve, re-attach and the simulated order are shared between tabs. Geometry and security scenarios never need a key.

**Content:** the Prismic repository `cabf5147` in production, `apps/site/fixtures/*.json` locally and in CI (ADR-006, SPEC §7.7), homepage order `nav_bar (sticky)`, `hero`, `mixed_cards`, `card_grid`, `reveal_banner`, `split_feature`, `call_to_action (shared)`, `resource_links`, plus a "Promo" link in the nav; an `about` page with two `card_grid` slices (SPEC §6.4); a `promo` page (`/promo`) with a sticky nav, flow slices and `promo_bar`, a bar fixed to the bottom of the viewport (SPEC §9.6). With fixtures, the picture inside the homepage hero is a screenshot of Live Review itself (Anna's and Boris's review windows, each with the other's cursor, and a numbered pin on a slice), served by the site from `apps/site/public/live-review-two-windows.jpg`; production shows the same picture from the Prismic media library (SPEC §7.7).

**Fresh state.** The landing generates a room id and keeps it in `?room=`, so a refresh keeps the room; "Start a new room" or a visit without the parameter gives a new one. Local threads vanish on reload.

## Review app

### Landing — `/` (built)

| Element        | Locator                        | Behaviour                                                                 |
| -------------- | ------------------------------ | ------------------------------------------------------------------------- |
| Plain pitch    | first paragraph under the heading "Live Review" | Reads "Review a live website together: see each other's cursors and leave comments that stay attached to the section they are about, even when the page changes." |
| Technical line | text, below the plain pitch, smaller and muted | Reads "Slice-anchored comments and live presence on a real headless-CMS site, inside a cross-origin review app." |
| Open as Anna   | link "Open as Anna"            | Opens `/r/<room>?as=anna` in a new tab                                    |
| Open as Boris  | link "Open as Boris"           | Opens `/r/<room>?as=boris` in a new tab; same room as Anna                |
| Start new room | button "Start a new room"      | Regenerates the room id in the URL (`/?room=…`)                           |
| Quota note     | text                           | Says the comment quota is shared by all visitors                          |

### Room — `/r/:room?as=anna|boris` (built; two tabs share it in live mode)

| Region           | Locator                                                                   | What it does                                                                                   | Status |
| ---------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------ |
| Top bar          | heading = room id; button "Share room" (copies the link; reads "Link copied" for 1.5 s); `aria-label="People here"` with one avatar per other connection; own avatar; in local mode the note "Local mode — presence and shared comments need a Liveblocks key" | Avatars from `useOthers`, hidden until connected. Does not widen the page in a window at least 760 px wide. The local-mode note gives way first: one line inside the bar, cut with an ellipsis (down to "L…"), full text on hover (`title`). The room id stays whole in a window 1024 px or wider and shrinks least, with an ellipsis, below that; hovering it shows the full id (`title`) (SPEC §12.1) | built |
| Device switcher  | radiogroup "Device": "Desktop 1440" / "Tablet 820" / "Mobile 390"         | Resizes and CSS-scales the iframe; sends `lr:set-ui-scale`                                     | built |
| Mode toggle      | button "Comment mode" (`aria-pressed`), shortcut `C`                      | Browse ⇄ Comment; `Esc` leaves comment mode and clears the selection                           | built |
| Simulated edit   | button "Simulated edit" (disabled with title "Loading the shared order…" until Storage is loaded) → menu "Move up", "Move down", "Remove", "Reset to published order" | Acts on the selected slice; hint "not saved to Prismic"; the order per page is shared through Liveblocks Storage in a live room. The button reads "Simulated edit •" while the page's stored order differs from the published one, also after the site has re-rendered in it (SPEC §7.6) | built |
| Preview pane     | `data-testid=preview-frame` (the iframe)                                  | The site; overlay inside. The pane itself never scrolls, only the site does; a state message (Loading, Blocked, Unsupported) is a card that scrolls inside itself in a short window; around the card the site stays usable (SPEC §12.1) | built |
| Sidebar          | `aside` "Threads": heading "Threads · <pageKey>", articles "Thread N by Anna" (meta line "Hidden at this width · ", "Approximate position · " for a point outside every slice, "Can't locate on this page · " when the thread's slice is on the page but cannot be measured, "Locating… · " before the slice list settles), region "Orphaned · slice removed" (badge "was on <Slice type>", one line, centred on the buttons "Re-attach", "Resolve"), details "Resolved · N" (button "Reopen"); "Threads appear once the site is connected." before the handshake | Threads for the current page, shared through Liveblocks in a live room (local to the tab without a key). Re-attach: enters comment mode with the note "Click where the thread should live now." (+ Cancel); the next click rewrites the thread's anchor for everyone, no composer. Quota: `role=alert` "The demo’s monthly comment quota is used up; presence still works" | built |
| Composer         | textbox "Comment", button "Send", button "Cancel"; in local mode only, the note "Comments stay in this tab: sharing needs a Liveblocks key" | Appears after a pin is placed; Send disabled while reconnecting | built |
| Connection bar   | `role=status` "Reconnecting… changes will sync when you’re back" (amber) / "Disconnected" + button "Retry" (red); toast `role=status` "Back online" / "Connection lost. Trying to reconnect…" | SPEC §11.5; Send disabled while not connected | built (live mode) |
| Debug HUD        | `?lr-debug=1`: `data-testid=hud`; rows `data-testid=hud-slice`, each with a button "Select <slice type>"; "invalid messages: N" (parent side), "overlay invalid: N", "ms/frame" | Off by default. The row button selects the slice (2 px outline in the iframe, drives Simulated edit) and scrolls to it (SPEC §8.4, §12.2) | built |

**States:** Loading `role=status` "Connecting to the site…" (built); Blocked `role=alert` "The site can't be reviewed here." + "Open the site in a new tab" (built); Unsupported `role=alert` "Overlay vN isn't supported by this review app — reload" (built); Empty "No comments on this page. Press C and click a slice." (built); Cap "This demo room has reached its 10 threads." (built); Expired room `role=alert` "This demo room expired" + link "Start a new room", at join and, for a room that expires while open, at the SDK's next re-auth instead of the red bar (SPEC §11.5) (built); Room full "This room is full (10 people). Start a new room." (built, untested live); Joining "Joining the room…" while the auth probe runs (built); Couldn't join `role=alert` "Couldn’t join the room" + button "Try again" + link "Start a new room" for a 5xx or network failure (built).

**Dev-only test seam:** `?lr-fake-peer=<slice type>` adds a synthetic peer "Anna" on that slice in local mode (not in production builds), so the peers → overlay path can be checked without a key.

## Overlay (inside the iframe, built)

| Element         | Locator (inside `live-review-overlay`)       | Notes                                                                          |
| --------------- | -------------------------------------------- | ------------------------------------------------------------------------------ |
| Host            | `live-review-overlay[data-mode=browse|comment]` | Top-layer popover; `data-mode` switches the capture layer                   |
| Hover highlight | `[data-lr=highlight][data-kind=hover]` + chip `[data-lr=chip]` "Mixed cards · 3" | Browse and comment mode                                            |
| Select a slice  | click the chip (ADR-005) → `[data-lr=highlight][data-kind=selected]` | 2 px outline; drives Simulated edit                                 |
| Peer selection  | `[data-lr=highlight][data-kind=peer]` with the peer's name chip | dashed; live mode only                                                 |
| Peer cursor     | `[data-lr=peer]` with the peer's name, "(stale)" when reconnecting | live mode only; peers on the same page key                          |
| Pin             | button "Thread N by Anna" (`[data-lr=pin]`), text "A1" | Grey when resolved (`data-resolved`), dashed when approximate (a point outside every slice); none for a slice that cannot be located |
| Draft pin       | `[data-lr=draft]`                            | Pulsing until sent or cancelled                                                |
| Comment cursor  | `[data-lr=capture]` + hint `[data-lr=hint]` "Click to comment" | Capture layer over the whole viewport                               |

## Site (built)

Top level: a cookie banner (`dialog` "Cookies", buttons "Accept", "Reject") and an analytics beacon to `/api/analytics`. Embedded by an allowed origin: neither, and `html[data-review=connected]` after the handshake. `/blocked` sends `frame-ancestors 'none'`. The "About" link navigates inside the iframe. `?order=<ids>` renders the slices in that order (ADR-003). `reveal_banner` has a button "Replay animation". `/promo` (homepage nav link "Promo"): `promo_bar` (`aside` "Promotion", link "Learn more") stays at the bottom of the viewport while the page scrolls; the HUD lists it as `fixed`; pins, cursors and outlines of flow slices that scroll under it are clipped, as under the sticky nav (SPEC §9.6). It has no close control. Move up/down on it changes nothing on the page; only its chip number ("Promo bar · 8" ↔ "· 7") and the "Simulated edit •" dot change. A spacer after the slice zone keeps the end of the last slice reachable above the bar (built).

## Cross-cutting

- **Two tabs are the feature** in live mode: open the same room as Anna and Boris. In local mode the second tab sees nothing of the first.
- **Errors:** every failure state is fixed text, never a raw code or stack.
- **Top level only:** the deployed review app sends `frame-ancestors 'none'` (SPEC §14.2), so a page that tries to frame it shows the browser's own refusal; locally only `pnpm e2e:build` sends it, the Vite dev server does not.
