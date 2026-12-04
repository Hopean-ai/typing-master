// GitHub sign-in (OAuth web flow) and cookie sessions.
//
// Needs two Worker secrets: GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET, from a
// GitHub OAuth App whose callback URL is https://<your-site>/auth/callback.
// GITHUB_OAUTH_BASE and GITHUB_API_BASE exist only so local tests can point at
// a fake GitHub; leave them unset in production.

const SESSION_COOKIE = 'tm_session';
const STATE_COOKIE = 'tm_oauth_state';
const SESSION_DAYS = 30;

export function authConfigured(env) {
  return Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);
}

const oauthBase = (env) => env.GITHUB_OAUTH_BASE || 'https://github.com';
const apiBase = (env) => env.GITHUB_API_BASE || 'https://api.github.com';

/** Handle /auth/* routes. Returns a Response, or null if the path isn't ours. */
export async function handleAuth(request, env, url) {
  const route = `${request.method} ${url.pathname}`;

  if (route === 'GET /auth/login') {
    if (!authConfigured(env)) return text('Sign-in is not set up on this site yet.', 503);
    const state = randomToken();
    const params = new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      redirect_uri: `${url.origin}/auth/callback`,
      scope: 'read:user',
      state,
      allow_signup: 'true',
    });
    return redirect(`${oauthBase(env)}/login/oauth/authorize?${params}`, [
      cookie(STATE_COOKIE, state, { maxAge: 600, secure: isSecure(url) }),
    ]);
  }

  if (route === 'GET /auth/callback') {
    if (!authConfigured(env)) return text('Sign-in is not set up on this site yet.', 503);
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const expected = readCookie(request, STATE_COOKIE);
    const clearState = cookie(STATE_COOKIE, '', { maxAge: 0, secure: isSecure(url) });
    if (!code || !state || !expected || !timingSafeEqual(state, expected)) {
      return redirect('/?signin=failed', [clearState]);
    }

    const tokenRes = await fetch(`${oauthBase(env)}/login/oauth/access_token`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: `${url.origin}/auth/callback`,
      }),
    });
    const tokenData = tokenRes.ok ? await tokenRes.json() : null;
    if (!tokenData?.access_token) return redirect('/?signin=failed', [clearState]);

    const userRes = await fetch(`${apiBase(env)}/user`, {
      headers: {
        authorization: `Bearer ${tokenData.access_token}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'typing-master',
      },
    });
    if (!userRes.ok) return redirect('/?signin=failed', [clearState]);
    const gh = await userRes.json();
    if (!Number.isInteger(gh.id) || typeof gh.login !== 'string') {
      return redirect('/?signin=failed', [clearState]);
    }

    // We only needed the GitHub token to read the profile; it isn't stored.
    const user = await env.DB.prepare(
      `INSERT INTO users (github_id, login, name, avatar_url) VALUES (?, ?, ?, ?)
       ON CONFLICT (github_id) DO UPDATE SET
         login = excluded.login, name = excluded.name, avatar_url = excluded.avatar_url
       RETURNING id`,
    )
      .bind(gh.id, gh.login, gh.name ?? null, gh.avatar_url ?? null)
      .first();

    const token = randomToken();
    const expires = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
    await env.DB.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await sha256(token), user.id, expires)
      .run();

    return redirect('/', [
      clearState,
      cookie(SESSION_COOKIE, token, { maxAge: SESSION_DAYS * 86400, secure: isSecure(url) }),
    ]);
  }

  if (route === 'POST /auth/logout') {
    if (!sameOrigin(request, url)) return text('Forbidden', 403);
    const token = readCookie(request, SESSION_COOKIE);
    if (token && env.DB) {
      await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256(token)).run();
    }
    return new Response(null, {
      status: 204,
      headers: { 'set-cookie': cookie(SESSION_COOKIE, '', { maxAge: 0, secure: isSecure(url) }) },
    });
  }

  return null;
}

/** The signed-in user for this request, or null. */
export async function getSessionUser(request, env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.login, u.name, u.avatar_url
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  )
    .bind(await sha256(token))
    .first();
  return row ?? null;
}

/** Reject cross-site writes. Browsers send Origin on POST. */
export function sameOrigin(request, url) {
  const origin = request.headers.get('origin');
  return origin === null || origin === url.origin;
}

// ---------- helpers ----------

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function readCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function isSecure(url) {
  return url.protocol === 'https:';
}

function cookie(name, value, { maxAge, secure }) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function redirect(location, cookies = []) {
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
}

function text(body, status) {
  return new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
