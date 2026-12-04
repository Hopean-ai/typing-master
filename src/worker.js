// Cloudflare Worker for Typing Master.
// Requests to /api/* and /auth/* run here; everything else is served from
// ./public by the assets binding.

import { validateResult } from './validate.js';
import { authConfigured, getSessionUser, handleAuth, sameOrigin } from './auth.js';
import { weakKeys } from '../public/js/practice.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/auth/')) {
      if (!env.DB) return json({ error: 'database_not_configured' }, 503);
      try {
        const res = await handleAuth(request, env, url);
        if (res) return res;
        return json({ error: 'not_found' }, 404);
      } catch (err) {
        console.error(err);
        return Response.redirect(`${url.origin}/?signin=failed`, 302);
      }
    }
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        console.error(err);
        return json({ error: 'internal_error' }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};

async function handleApi(request, env, url) {
  const route = `${request.method} ${url.pathname}`;

  if (route === 'GET /api/health') {
    return json({ ok: true, database: Boolean(env.DB) });
  }

  if (!env.DB) return json({ error: 'database_not_configured' }, 503);

  const user = await getUser(request, env);

  switch (route) {
    case 'GET /api/me':
      return json({ user, authConfigured: authConfigured(env) || env.DEV_AUTH === '1' });

    case 'POST /api/results': {
      if (!sameOrigin(request, url)) return json({ error: 'forbidden' }, 403);
      if (!user) return json({ error: 'not_signed_in' }, 401);
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'invalid_json' }, 400);
      }
      const checked = validateResult(body);
      if (!checked.ok) return json({ error: 'invalid_result', detail: checked.error }, 400);
      const r = checked.value;
      const row = await env.DB.prepare(
        `INSERT INTO results (user_id, mode, source, duration_sec, wpm, raw_wpm, accuracy,
           correct_keystrokes, incorrect_keystrokes, correct_words, incorrect_words, key_stats)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at`,
      )
        .bind(
          user.id, r.mode, r.source, r.durationSec, r.wpm, r.rawWpm, r.accuracy,
          r.correctKeystrokes, r.incorrectKeystrokes, r.correctWords, r.incorrectWords,
          r.keyStats ? JSON.stringify(r.keyStats) : null,
        )
        .first();
      return json({ result: { ...r, id: row.id, createdAt: row.created_at } }, 201);
    }

    case 'GET /api/results': {
      if (!user) return json({ error: 'not_signed_in' }, 401);
      const limit = clampInt(url.searchParams.get('limit'), 1, 200, 50);
      const { results } = await env.DB.prepare(
        `SELECT id, mode, source, duration_sec, wpm, raw_wpm, accuracy, correct_keystrokes,
                incorrect_keystrokes, correct_words, incorrect_words, created_at
         FROM results WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
        .bind(user.id, limit)
        .all();
      return json({ results: results.map(toApiResult) });
    }

    case 'GET /api/stats': {
      if (!user) return json({ error: 'not_signed_in' }, 401);
      const { results } = await env.DB.prepare(
        `SELECT duration_sec, COUNT(*) AS tests, MAX(wpm) AS best_wpm,
                AVG(wpm) AS avg_wpm, AVG(accuracy) AS avg_accuracy
         FROM results WHERE user_id = ? GROUP BY duration_sec ORDER BY duration_sec`,
      )
        .bind(user.id)
        .all();
      return json({
        stats: results.map((s) => ({
          durationSec: s.duration_sec,
          tests: s.tests,
          bestWpm: round1(s.best_wpm),
          avgWpm: round1(s.avg_wpm),
          avgAccuracy: round1(s.avg_accuracy),
        })),
      });
    }

    case 'GET /api/weak-keys': {
      if (!user) return json({ error: 'not_signed_in' }, 401);
      // Combine key stats from the last 100 tests.
      const { results } = await env.DB.prepare(
        `SELECT key_stats FROM results WHERE user_id = ? AND key_stats IS NOT NULL
         ORDER BY created_at DESC, id DESC LIMIT 100`,
      )
        .bind(user.id)
        .all();
      const combined = {};
      for (const row of results) {
        let stats;
        try {
          stats = JSON.parse(row.key_stats);
        } catch {
          continue;
        }
        for (const [k, [hits, misses]] of Object.entries(stats)) {
          const c = (combined[k] ??= [0, 0]);
          c[0] += hits;
          c[1] += misses;
        }
      }
      return json({ keyStats: combined, weakKeys: weakKeys(combined) });
    }

    default:
      return json({ error: 'not_found' }, 404);
  }
}

/**
 * The signed-in user, or null. For local development only, DEV_AUTH=1 in
 * .dev.vars (never set in production) signs everyone in as a fixed test user.
 */
async function getUser(request, env) {
  const sessionUser = await getSessionUser(request, env);
  if (sessionUser) return sessionUser;
  if (env.DEV_AUTH === '1') {
    return env.DB.prepare(
      `INSERT INTO users (github_id, login, name) VALUES (0, 'dev', 'Local developer')
       ON CONFLICT (github_id) DO UPDATE SET login = excluded.login
       RETURNING id, login, name, avatar_url`,
    ).first();
  }
  return null;
}

function toApiResult(r) {
  return {
    id: r.id,
    mode: r.mode,
    source: r.source,
    durationSec: r.duration_sec,
    wpm: r.wpm,
    rawWpm: r.raw_wpm,
    accuracy: r.accuracy,
    correctKeystrokes: r.correct_keystrokes,
    incorrectKeystrokes: r.incorrect_keystrokes,
    correctWords: r.correct_words,
    incorrectWords: r.incorrect_words,
    createdAt: r.created_at,
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function round1(n) {
  return Math.round(n * 10) / 10;
}
