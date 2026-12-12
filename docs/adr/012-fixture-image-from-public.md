# ADR-012: A fixture image may be a file of the site, rendered with `next/image`

- Status: Accepted

## Context

The homepage hero shows a picture of Live Review itself. Local runs, CI and preview deploys must not depend on a live service for it (ADR-006): the file has to travel with the repository. The production repository holds the same file in its media library.

Every image in the site goes through `PrismicNextImage`, whose imgix loader calls `new URL(field.url)` and appends imgix parameters. A root-relative path throws there, and a file in `public/` is not an imgix URL. The options were:

1. **A root-relative path in the fixture, rendered with `next/image` by the Hero.** One branch in the slice, on `isSiteFile(url)` (`apps/site/src/content/site-file.ts`: a path that starts with one `/`, so a protocol-relative `//host/…` URL is not taken for a file). Next's own optimizer serves it from the site's origin; no `images` configuration and no CSP change.
2. **An absolute URL in the fixture** (`http://localhost:3000/live-review-two-windows.jpg`) through the imgix loader. The fixture would have to know the site's origin, which differs between `pnpm dev`, `pnpm e2e:build`, a machine with another port and a preview deploy, and `images.remotePatterns` would have to allow that host.
3. **A custom loader or a wrapper component for every image field.** A new layer for one field of one slice.

## Decision

Option 1, in the Hero's interface image only. `apps/site/fixtures/homepage.json` points `interface_image` at `/live-review-two-windows.jpg`, a file in `apps/site/public/`, with its real dimensions. The Hero gives a root-relative path to `next/image` and every other URL to `PrismicNextImage`, as before.

## Consequences

- With fixtures, the hero picture is requested from the site itself (`/_next/image?url=%2Flive-review-two-windows.jpg…`), in `next dev` and in `next start`; `tests/e2e/site.spec.ts` asserts that at top level and framed in a room, in both runs.
- Production reads Prismic, where the same picture is uploaded to the repository's media library. Its Prismic URL takes the `PrismicNextImage` path; the `next/image` branch is not used there. A new picture has to be replaced in both places.
- A replaced picture gets a new file name, because Next's image optimizer caches each rendered width by URL, not by content (4 hours by default).
- Other image fields still accept Prismic URLs only. A second field that needs a site file repeats the branch or, at that point, earns a shared component.
- The picture is a capture of a development room: its room id is visible and stops working when the room expires after 24 hours. `/promo` keeps the starter's picture in its hero.
