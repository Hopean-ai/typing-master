# Typing Master

An open-source typing skills training website.

## What it does today

- Timed typing tests (15, 30 or 60 seconds) on common English words
- Live words per minute (WPM) and accuracy while you type
- Mistakes highlighted as you go, with a results screen at the end

Coming next: GitHub sign-in with saved history, then drills that target the keys you miss most.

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

To try the API locally with a fake signed-in user:

```sh
npm install
echo DEV_AUTH=1 > .dev.vars        # local only, never set in production
npx wrangler d1 migrations apply typing-master --local
npx wrangler dev
```
