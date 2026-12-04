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
