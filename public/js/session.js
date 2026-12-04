// Who is signed in, and the sign-in / sign-out control in the header.

async function fetchMe() {
  try {
    const res = await fetch('/api/me', { credentials: 'same-origin' });
    if (!res.ok) return { user: null, authConfigured: false };
    return await res.json();
  } catch {
    // Opened as plain static files with no Worker behind them.
    return { user: null, authConfigured: false };
  }
}

/** Resolves to { user, authConfigured } once known. */
export const session = fetchMe();

function renderAuth({ user, authConfigured }) {
  const el = document.getElementById('auth');
  if (!el) return;
  el.textContent = '';

  if (user) {
    if (user.avatar_url) {
      const img = document.createElement('img');
      img.src = user.avatar_url;
      img.alt = '';
      img.className = 'avatar';
      img.width = 24;
      img.height = 24;
      el.appendChild(img);
    }
    const name = document.createElement('span');
    name.className = 'user-login';
    name.textContent = user.login;
    el.appendChild(name);

    const out = document.createElement('button');
    out.type = 'button';
    out.className = 'link-button';
    out.textContent = 'Sign out';
    out.addEventListener('click', async () => {
      await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });
      location.reload();
    });
    el.appendChild(out);
  } else if (authConfigured) {
    const a = document.createElement('a');
    a.href = '/auth/login';
    a.className = 'signin';
    a.textContent = 'Sign in with GitHub';
    el.appendChild(a);
  }

  if (new URLSearchParams(location.search).get('signin') === 'failed') {
    const msg = document.createElement('span');
    msg.className = 'auth-error';
    msg.textContent = 'Sign-in failed, please try again.';
    el.appendChild(msg);
  }
}

session.then(renderAuth);
