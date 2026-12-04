# Typing Master

An open-source typing skills training website.

## What it does today

- Timed typing tests (15, 30 or 60 seconds) with live words per minute (WPM) and accuracy
- Three kinds of practice: common English words, **weak keys** (words built around the keys you miss most), and **custom text** (paste any text or code)
- Sign in with GitHub to save every result, then see your best and average scores, a speed chart, and your weakest keys on the History page
- Signed out, everything still works; weak-key tracking is kept in your browser

## Run it locally

It's plain HTML, CSS and JavaScript with no build step. Serve the `public` folder with any static server:

```sh
npx serve public
# or, with the Cloudflare Worker setup:
npx wrangler dev
```

## Tests

```sh
npm test
```

## How scores are calculated

- **WPM:** characters in correctly typed words (plus the space after each) divided by 5, per minute. Mistakes you leave behind don't count.
- **Raw WPM:** every character typed, divided by 5, per minute.
- **Accuracy:** correct keystrokes divided by all keystrokes. Mistakes you fix still count against accuracy.

## Deploying

The site is served by a Cloudflare Worker with static assets (see `wrangler.jsonc`).

## License

MIT

## API and database

`src/worker.js` handles `/api/*`; everything else comes from `public/`. Results are stored in a Cloudflare D1 database (binding `DB`, schema in `migrations/`).

| Route | What it does |
| --- | --- |
| `GET /api/health` | Up check, and whether the database is connected |
| `GET /api/me` | The signed-in user, or `null` |
| `POST /api/results` | Save a finished test (signed in only) |
| `GET /api/results?limit=50` | Your recent results, newest first |
| `GET /api/stats` | Best and average WPM and accuracy per test length |
| `GET /api/weak-keys` | Per-key hits and misses over your last 100 tests, and the weakest keys |
| `GET /auth/login`, `/auth/callback` | GitHub sign-in |
| `POST /auth/logout` | Sign out |

## Setting up GitHub sign-in

1. Create a GitHub OAuth App at <https://github.com/settings/applications/new>. Homepage URL: your site. Authorization callback URL: `https://<your-site>/auth/callback`.
2. Add its client ID and a client secret to the Worker as secrets named `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (Cloudflare dashboard > Workers > typing-master > Settings > Variables and Secrets, or `npx wrangler secret put GITHUB_CLIENT_SECRET`).
3. Apply database migrations: `npm run db:migrate`.

Until both secrets are set, the site hides the sign-in button and works signed out.

Sign-in only asks GitHub for `read:user`. The GitHub token is used once to read your profile and is not stored; the site keeps its own session cookie (HttpOnly, 30 days), stored in the database only as a SHA-256 hash.

To try the API locally with a fake signed-in user (or put `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET` from a test OAuth App with callback `http://localhost:8787/auth/callback` in `.dev.vars` instead):

```sh
npm install
echo DEV_AUTH=1 > .dev.vars        # local only, never set in production
npx wrangler d1 migrations apply typing-master --local
npx wrangler dev
```
