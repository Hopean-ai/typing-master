import { session } from './session.js';

const SOURCE_LABELS = { common: 'common', weak: 'weak keys', custom: 'custom' };

const msg = document.getElementById('history-message');
const content = document.getElementById('history-content');
let allResults = [];

async function getJson(path) {
  const res = await fetch(path, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function main() {
  const { user, authConfigured } = await session;
  if (!user) {
    msg.textContent = '';
    if (authConfigured) {
      msg.append('Sign in to keep a history of your tests. ');
      const a = document.createElement('a');
      a.href = '/auth/login';
      a.textContent = 'Sign in with GitHub';
      msg.append(a);
    } else {
      msg.textContent = 'Sign-in is not set up on this site yet, so there is no history to show.';
    }
    return;
  }

  try {
    const [{ results }, { stats }, { weakKeys, keyStats }] = await Promise.all([
      getJson('/api/results?limit=200'),
      getJson('/api/stats'),
      getJson('/api/weak-keys'),
    ]);
    allResults = results;
    if (results.length === 0) {
      msg.textContent = '';
      msg.append('No tests yet. ');
      const a = document.createElement('a');
      a.href = '/';
      a.textContent = 'Take your first test';
      msg.append(a, '.');
      return;
    }
    msg.hidden = true;
    content.hidden = false;
    renderStats(stats);
    renderChart('all');
    renderWeakKeys(weakKeys, keyStats);
    renderRecent(results.slice(0, 25));
  } catch (err) {
    console.error(err);
    msg.textContent = "Couldn't load your history. Try refreshing the page.";
  }
}

function renderStats(stats) {
  const wrap = document.getElementById('stat-cards');
  wrap.textContent = '';
  for (const s of stats) {
    const card = document.createElement('div');
    card.className = 'stat-card';
    card.innerHTML = `
      <div class="stat-card-title">${s.durationSec} seconds</div>
      <div class="stat-card-best"><span class="value">${Math.round(s.bestWpm)}</span> <span class="label">best wpm</span></div>
      <div class="stat-card-row"><span>average</span><span>${Math.round(s.avgWpm)} wpm</span></div>
      <div class="stat-card-row"><span>accuracy</span><span>${Math.round(s.avgAccuracy)}%</span></div>
      <div class="stat-card-row"><span>tests</span><span>${s.tests}</span></div>`;
    wrap.appendChild(card);
  }
}

/** Inline SVG line chart of WPM per test, oldest on the left. */
function renderChart(filter) {
  const box = document.getElementById('chart');
  const points = allResults
    .filter((r) => filter === 'all' || r.durationSec === Number(filter))
    .slice(0, 100)
    .reverse();
  box.textContent = '';
  if (points.length < 2) {
    box.innerHTML = '<p class="muted">Take a couple more tests to see a trend.</p>';
    return;
  }

  const W = 800;
  const H = 260;
  const pad = { l: 40, r: 16, t: 16, b: 28 };
  const maxWpm = Math.max(20, ...points.map((p) => p.wpm));
  const top = Math.ceil(maxWpm / 20) * 20;
  const x = (i) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / top) * (H - pad.t - pad.b);

  const grid = [];
  for (let v = 0; v <= top; v += top / 4) {
    grid.push(`<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`);
    grid.push(`<text x="${pad.l - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${Math.round(v)}</text>`);
  }
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.wpm).toFixed(1)}`).join(' ');

  // Rolling average of the last 10 tests, to show the trend through the noise.
  const avg = points.map((_, i) => {
    const win = points.slice(Math.max(0, i - 9), i + 1);
    return win.reduce((s, p) => s + p.wpm, 0) / win.length;
  });
  const avgLine = avg.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  const dots = points
    .map(
      (p, i) =>
        `<circle cx="${x(i).toFixed(1)}" cy="${y(p.wpm).toFixed(1)}" r="3" class="dot"><title>${Math.round(p.wpm)} wpm, ${Math.round(p.accuracy)}% · ${formatDate(p.createdAt)}</title></circle>`,
    )
    .join('');

  box.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="WPM for your last ${points.length} tests">
      ${grid.join('')}
      <path d="${line}" class="series"/>
      <path d="${avgLine}" class="trend"/>
      ${dots}
      <text x="${pad.l}" y="${H - 6}" class="axis">oldest</text>
      <text x="${W - pad.r}" y="${H - 6}" class="axis" text-anchor="end">latest</text>
    </svg>
    <div class="legend"><span class="key series-key"></span>wpm per test <span class="key trend-key"></span>10-test average</div>`;
}

function renderWeakKeys(weak, keyStats) {
  const wrap = document.getElementById('weak-keys');
  wrap.textContent = '';
  if (weak.length === 0) {
    wrap.innerHTML = '<p class="muted">No weak keys stand out yet. Keep practicing and they will show up here.</p>';
    document.getElementById('practice-link').hidden = true;
    return;
  }
  for (const k of weak) {
    const [hits, misses] = keyStats[k.key] ?? [0, 0];
    const el = document.createElement('div');
    el.className = 'weak-key';
    el.innerHTML = `<kbd>${k.key}</kbd><span>${k.missRate}% missed</span><span class="muted">${misses} of ${hits + misses}</span>`;
    wrap.appendChild(el);
  }
  document.getElementById('practice-link').addEventListener('click', () => {
    try {
      localStorage.setItem('tm:source', 'weak');
    } catch {
      /* storage unavailable */
    }
  });
}

function renderRecent(results) {
  const body = document.getElementById('recent');
  body.textContent = '';
  for (const r of results) {
    const tr = document.createElement('tr');
    for (const v of [
      formatDate(r.createdAt),
      `${r.durationSec}s`,
      SOURCE_LABELS[r.source] ?? r.source,
      Math.round(r.wpm),
      `${Math.round(r.accuracy)}%`,
    ]) {
      const td = document.createElement('td');
      td.textContent = String(v);
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
}

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

document.querySelectorAll('.chart-filters .duration').forEach((btn) =>
  btn.addEventListener('click', () => {
    document
      .querySelectorAll('.chart-filters .duration')
      .forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
    renderChart(btn.dataset.filter);
  }),
);

main();
