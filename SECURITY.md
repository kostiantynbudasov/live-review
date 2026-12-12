# Security

Live Review is a public demo. This file says what it protects, how, and what it does not. The design
behind it is in [`SPEC.md`](SPEC.md) §8.1 (the frame seam), §11 (rooms and auth) and §13.3 (secrets
in tests).

## Reporting a problem

Open a [private security advisory](https://github.com/kostiantynbudasov/live-review/security/advisories/new)
on this repository. Please do not put details of a vulnerability in a public issue; if the advisory form is not available, open an issue that only asks for a private contact.

## Who is who

- **The review app** (`apps/review`, `live-review-demo.vercel.app`) owns all data. It is the only
  Liveblocks client.
- **The site** (`apps/site`, `live-review-site.vercel.app`) stands for a customer's site. It loads one
  script, the overlay, and only when the review app frames it.
- **The overlay** (`packages/overlay`) draws inside the site. It has no network access and no secret;
  it talks to the review app through `postMessage` only.
- **The server side** is three serverless functions in `apps/review/api/` (auth, threads, cleanup) and the site's four Next.js API routes in `apps/site/src/app/api/` (preview, exit-preview, revalidate, analytics).

## Authentication and authorization

There are no accounts. "Open as Anna" and "Open as Boris" are the login: the server accepts one of
the two names and takes the name, colour and avatar from its own list, never from the request.

The room URL is the capability. A room id is `lr-demo:` plus 16 random base32 characters (80 bits), so
rooms cannot be guessed. Rooms are created with `defaultAccesses: ['room:write']`: whoever knows the id
can join. A room older than 24 hours is refused (410), and a daily cron deletes it.

A real product would change one function: take the user from a session instead of the request body,
check that user's right to the room (401 / 403), and create rooms with group access
(`groupsAccesses`) instead of `defaultAccesses`.

## Secrets

| Secret | Read by | Stored in | If it leaks |
| --- | --- | --- | --- |
| `LIVEBLOCKS_SECRET_KEY` (`sk_…`) | `apps/review/server/`, `apps/review/api/`, the test suite | `.env` locally (git-ignored); the GitHub Actions secret `LIVEBLOCKS_SECRET_KEY_CI`; Vercel, project `live-review-demo`, Production, Sensitive | Full control of that Liveblocks project: read and delete every room and comment, mint any token. Rotate at once |
| `CRON_SECRET` | `apps/review/api/cleanup.ts` (passed to `server/cleanup.ts`) | Vercel, Production, Sensitive | Someone can run the cleanup early. It deletes only rooms older than 24 hours |
| `PRISMIC_WEBHOOK_SECRET` | `apps/site/src/app/api/revalidate/route.ts` only | Vercel, project `live-review-site`, Production, Sensitive; the same value in the Prismic repository's webhook settings | Someone can make the site drop its content cache and re-fetch published content. Rotate in both places, then redeploy the site |

Not secrets, and public by design: `NEXT_PUBLIC_REVIEW_ORIGINS` and `SITE_ORIGIN` are baked into the
pages at build time. Anything prefixed `NEXT_PUBLIC_` or `VITE_` ends up in the browser.

Rules:

- **One key per environment.** The Development Liveblocks project's key serves local runs and CI; the
  Production project's key serves only the demo. A leaked test key cannot read or delete the demo's rooms, but it can spend the comment quota, which the Free plan counts per account.
- **Never in git, chat or a command argument.** `.env.example` holds a placeholder;
  `gh secret set NAME` without a value prompts for it, so it stays out of shell history.
- **The browser never sees the key.** `POST /api/liveblocks-auth` uses it to ask Liveblocks for a
  short-lived signed ID token and returns only that token. The function refuses a public `pk_` key.
- **A missing setting denies.** Without `CRON_SECRET` the cleanup answers 401 to everyone; without
  `PRISMIC_WEBHOOK_SECRET` the site's `/api/revalidate` answers 401 to everyone; without
  `NEXT_PUBLIC_REVIEW_ORIGINS` the production site trusts no framing origin. Without a Liveblocks key
  the demo falls back to local mode, which the nightly production smoke test reports.
- **Logs carry error messages, not secrets.** The review app's functions log an error's message (or the thrown value), and the cleanup logs the id of an expired room it could not delete; no key, token or request body is logged.
- **Secrets are compared in constant time** (`crypto.timingSafeEqual` in the cleanup and in the site's `/api/revalidate`).

### If a key leaks

1. Rotate it in the Liveblocks dashboard; the old key stops working.
2. Put the new key where that key is read, and nowhere else: a Development key goes into `.env` and `gh secret set LIVEBLOCKS_SECRET_KEY_CI`; a Production key goes only into Vercel, project `live-review-demo`.
3. For a Production key, redeploy: Vercel functions read new values only in a new deployment.
4. Check: `pnpm e2e --grep @realtime` locally, `gh workflow run smoke.yml` for production.

Rewriting git history does not un-leak a key: the repository is public. Rotation is always required.

## What protects each endpoint

| Surface | Risk | Protection |
| --- | --- | --- |
| `POST /api/liveblocks-auth` | Bots create rooms until the Free plan's 500 active rooms a month run out | zod schema and the room-id pattern; Vercel Firewall rate limit (10 requests a minute per IP, then 429); 410 for rooms past 24 hours |
| `GET /api/threads` | Reading a room's threads | Needs the 80-bit room id. Not rate-limited |
| `GET /api/cleanup` | Someone triggers the cleanup | `Authorization: Bearer $CRON_SECRET`, constant-time compare; no secret configured means 401 |
| The site in a foreign frame | A page frames the site and drives its overlay | The site's CSP `frame-ancestors` names only itself and the review app; the overlay loads only for an allowed parent; every message is checked for origin, source window and schema |
| The review app in a foreign frame | Clickjacking | CSP `frame-ancestors 'none'` |
| The review app's page | Injected script | CSP `default-src 'self'`: no inline or third-party script; `connect-src` only itself and `*.liveblocks.io`; `frame-src` only the site. Accepted gap: `img-src https:` would let a script that did run leak data through an image URL |
| `GET /api/preview`, `GET /api/exit-preview` (site) | Entering or leaving Prismic draft mode | Anyone can call it, but drafts are fetched with the preview token, which Prismic issues only to signed-in editors; a forged token shows nothing unpublished |
| `POST /api/analytics` (site) | Noise | A no-op that answers 204; it logs the body only outside production |
| `POST /api/revalidate` (site) | Anyone can clear the site's content cache | The Prismic webhook's `secret` (JSON body) must equal `PRISMIC_WEBHOOK_SECRET`, constant-time compare; no secret configured means 401. To rotate: set the new value in the Prismic webhook and in the site's Vercel project, then redeploy; publishes in between get 401 until both match. Prismic sends a shared secret, not a signature, so a leaked secret allows re-fetches until it is rotated |
