import { TypingTest, randomWords } from './typing-test.js';
import { COMMON_WORDS } from './words.js';
import { weakKeys, weakKeyWords, textToWords, mergeKeyStats } from './practice.js';
import { session } from './session.js';

const WORD_BATCH = 120;

const els = {
  wordsBox: document.getElementById('words-box'),
  words: document.getElementById('words'),
  input: document.getElementById('input'),
  timer: document.getElementById('timer'),
  liveWpm: document.getElementById('live-wpm'),
  liveAcc: document.getElementById('live-acc'),
  test: document.getElementById('test'),
  results: document.getElementById('results'),
  restart: document.getElementById('restart'),
  durations: document.querySelectorAll('.duration'),
  sources: document.querySelectorAll('.source'),
  practiceNote: document.getElementById('practice-note'),
  customDialog: document.getElementById('custom-dialog'),
  customText: document.getElementById('custom-text'),
  saveStatus: document.getElementById('save-status'),
  r: {
    wpm: document.getElementById('r-wpm'),
    acc: document.getElementById('r-acc'),
    raw: document.getElementById('r-raw'),
    keys: document.getElementById('r-keys'),
    words: document.getElementById('r-words'),
    time: document.getElementById('r-time'),
  },
};

// ---------- Saved preferences (this browser only) ----------

function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

let duration = [15, 30, 60].includes(Number(load('tm:duration'))) ? Number(load('tm:duration')) : 30;
let source = ['common', 'weak', 'custom'].includes(load('tm:source')) ? load('tm:source') : 'common';
let customWords = textToWords(load('tm:customText', ''));
if (source === 'custom' && customWords.length === 0) source = 'common';

let test;
let tick = null;
let renderedCount = 0;
let customCursor = 0;
let currentWeak = [];

function localKeyStats() {
  try {
    return JSON.parse(load('tm:keyStats', '{}')) || {};
  } catch {
    return {};
  }
}

// ---------- Where the words come from ----------

function nextWords(count) {
  if (source === 'weak' && currentWeak.length > 0) {
    return weakKeyWords(COMMON_WORDS, currentWeak.map((k) => k.key), count);
  }
  if (source === 'custom' && customWords.length > 0) {
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(customWords[customCursor % customWords.length]);
      customCursor++;
    }
    return out;
  }
  return randomWords(COMMON_WORDS, count);
}

/** Weak keys from your account if signed in, otherwise from this browser. */
async function loadWeakKeys() {
  const { user } = await session;
  if (user) {
    try {
      const res = await fetch('/api/weak-keys', { credentials: 'same-origin' });
      if (res.ok) return (await res.json()).weakKeys;
    } catch {
      /* fall back to local */
    }
  }
  return weakKeys(localKeyStats());
}

function updatePracticeNote() {
  const note = els.practiceNote;
  if (source === 'weak') {
    note.hidden = false;
    note.textContent = currentWeak.length
      ? `Drilling the keys you miss most: ${currentWeak.map((k) => k.key).join(' ')}`
      : 'Not enough data on your weak keys yet. Take a few tests and they will show up here. Using common words for now.';
  } else if (source === 'custom') {
    note.hidden = false;
    note.textContent = `Practicing your own text (${customWords.length} words). `;
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'link-button';
    edit.textContent = 'Change text';
    edit.addEventListener('click', openCustomDialog);
    note.appendChild(edit);
  } else {
    note.hidden = true;
    note.textContent = '';
  }
}

async function setSource(next) {
  source = next;
  save('tm:source', source);
  if (source === 'weak') currentWeak = await loadWeakKeys();
  newTest();
}

function openCustomDialog() {
  els.customText.value = load('tm:customText', '');
  els.customDialog.showModal();
  els.customText.focus();
}

els.customDialog.addEventListener('close', () => {
  if (els.customDialog.returnValue === 'save') {
    const text = els.customText.value;
    const words = textToWords(text);
    if (words.length > 0) {
      save('tm:customText', text);
      customWords = words;
      setSource('custom');
      return;
    }
  }
  // Cancelled, or nothing pasted: stay on whatever we had.
  if (source === 'custom' && customWords.length === 0) setSource('common');
  else newTest();
});

// ---------- Setup ----------

function newTest() {
  clearInterval(tick);
  tick = null;
  customCursor = 0;
  test = new TypingTest(nextWords(WORD_BATCH), duration);
  els.words.innerHTML = '';
  els.words.style.transform = '';
  renderedCount = 0;
  appendWordEls();
  els.results.hidden = true;
  els.test.hidden = false;
  els.timer.textContent = String(duration);
  els.liveWpm.textContent = '0 wpm';
  els.liveAcc.textContent = '100%';
  els.input.value = '';
  els.durations.forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.duration) === duration)));
  els.sources.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.source === source)));
  els.saveStatus.textContent = '';
  updatePracticeNote();
  renderWord(0);
  focusInput();
}

function appendWordEls() {
  const frag = document.createDocumentFragment();
  for (let i = renderedCount; i < test.words.length; i++) {
    const w = document.createElement('div');
    w.className = 'word';
    for (const ch of test.words[i]) {
      const l = document.createElement('span');
      l.className = 'letter';
      l.textContent = ch;
      w.appendChild(l);
    }
    frag.appendChild(w);
  }
  els.words.appendChild(frag);
  renderedCount = test.words.length;
}

// ---------- Rendering ----------

function wordEl(i) {
  return els.words.children[i];
}

/** Redraw one word's letters from the test state. */
function renderWord(i) {
  const el = wordEl(i);
  if (!el) return;
  const target = test.words[i];
  const typed = test.typed[i] ?? '';
  const isCurrent = i === test.index;

  // Remove extra letters from a previous render, then re-add.
  el.querySelectorAll('.extra').forEach((n) => n.remove());
  const letters = el.querySelectorAll('.letter');

  letters.forEach((l, j) => {
    l.classList.remove('correct', 'incorrect', 'caret');
    if (j < typed.length) l.classList.add(typed[j] === target[j] ? 'correct' : 'incorrect');
  });

  for (let j = target.length; j < typed.length; j++) {
    const extra = document.createElement('span');
    extra.className = 'letter extra';
    extra.textContent = typed[j];
    el.appendChild(extra);
  }

  el.classList.remove('caret-end');
  if (isCurrent) {
    const all = el.querySelectorAll('.letter');
    if (typed.length < all.length) all[typed.length].classList.add('caret');
    else el.classList.add('caret-end');
  }

  const done = i < test.index;
  el.classList.toggle('error', done && !test.isWordCorrect(i));
}

/** Keep the current word on the first or second visible line. */
function scrollToCurrent() {
  const el = wordEl(test.index);
  if (!el) return;
  const lineHeight = el.offsetHeight;
  const offset = el.offsetTop - lineHeight;
  els.words.style.transform = offset > 0 ? `translateY(${-offset}px)` : '';
}

function renderLive() {
  const now = performance.now();
  const s = test.stats(now);
  const left = Math.max(0, Math.ceil(test.durationSec - s.seconds));
  els.timer.textContent = String(left);
  // WPM swings wildly in the first second or two, so wait before showing it.
  els.liveWpm.textContent = s.seconds >= 2 ? `${Math.round(s.wpm)} wpm` : '– wpm';
  els.liveAcc.textContent = `${Math.round(s.accuracy)}%`;
}

function showResults() {
  const r = test.result();
  els.r.wpm.textContent = String(Math.round(r.wpm));
  els.r.acc.textContent = `${Math.round(r.accuracy)}%`;
  els.r.raw.textContent = String(Math.round(r.rawWpm));
  els.r.keys.textContent = `${r.correctKeystrokes} / ${r.incorrectKeystrokes}`;
  els.r.keys.title = 'correct / incorrect';
  els.r.words.textContent = `${r.correctWords} / ${r.incorrectWords}`;
  els.r.words.title = 'correct / incorrect';
  els.r.time.textContent = `${r.durationSec}s`;
  els.test.hidden = true;
  els.results.hidden = false;
  els.restart.focus();
  document.dispatchEvent(new CustomEvent('typing-test:complete', { detail: r }));
  recordResult(r);
}

async function recordResult(r) {
  // Always keep key stats in this browser, so weak-key practice works signed out.
  save('tm:keyStats', JSON.stringify(mergeKeyStats(localKeyStats(), r.keyStats)));

  const { user, authConfigured } = await session;
  if (!user) {
    els.saveStatus.textContent = authConfigured ? 'Sign in with GitHub to save your results and see your history.' : '';
    return;
  }
  els.saveStatus.textContent = 'Saving…';
  try {
    const res = await fetch('/api/results', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...r, source }),
    });
    if (!res.ok) throw new Error(String(res.status));
    els.saveStatus.textContent = '';
    els.saveStatus.append('Saved to your ');
    const a = document.createElement('a');
    a.href = '/history.html';
    a.textContent = 'history';
    els.saveStatus.append(a, '.');
    if (source === 'weak') currentWeak = await loadWeakKeys();
  } catch {
    els.saveStatus.textContent = "Couldn't save this result. Check your connection and try another test.";
  }
}

// ---------- Timer ----------

function startTimer() {
  if (tick) return;
  els.wordsBox.classList.add('typing');
  tick = setInterval(() => {
    const now = performance.now();
    if (test.elapsedSec(now) >= test.durationSec) {
      test.finish(test.startTime + test.durationSec * 1000);
      clearInterval(tick);
      tick = null;
      showResults();
      return;
    }
    renderLive();
  }, 100);
}

let typingPause;
function markTyping() {
  // Stop the caret blinking while keys are being pressed.
  els.wordsBox.classList.add('typing');
  clearTimeout(typingPause);
  typingPause = setTimeout(() => els.wordsBox.classList.remove('typing'), 600);
}

// ---------- Input ----------

function handleChar(ch) {
  if (test.finished) return;
  const now = performance.now();
  const prevIndex = test.index;

  if (ch === ' ') test.space(now);
  else test.type(ch, now);

  if (test.started) startTimer();
  markTyping();

  if (test.index !== prevIndex) {
    renderWord(prevIndex);
    if (test.words.length - test.index < 40) {
      test.addWords(nextWords(WORD_BATCH));
      appendWordEls();
    }
    scrollToCurrent();
  }
  renderWord(test.index);
}

function handleBackspace(wholeWord) {
  if (test.finished) return;
  const prevIndex = test.index;
  if (wholeWord) {
    // Ctrl/Alt+Backspace clears the current word (or steps back into the previous one).
    if (test.currentTyped.length === 0) test.backspace();
    while (test.currentTyped.length > 0) test.backspace();
  } else {
    test.backspace();
  }
  markTyping();
  if (test.index !== prevIndex) {
    renderWord(prevIndex);
    scrollToCurrent();
  }
  renderWord(test.index);
}

// The hidden input catches keystrokes on both desktop and mobile keyboards.
els.input.addEventListener('keydown', (e) => {
  if (e.key === 'Backspace') {
    e.preventDefault();
    handleBackspace(e.ctrlKey || e.altKey || e.metaKey);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    newTest();
  }
});

els.input.addEventListener('input', (e) => {
  const value = els.input.value;
  els.input.value = '';
  if (e.inputType === 'deleteContentBackward') {
    handleBackspace(false);
    return;
  }
  for (const ch of value) handleChar(ch === ' ' ? ' ' : ch);
});

function focusInput() {
  els.input.focus({ preventScroll: true });
  els.wordsBox.classList.remove('blurred');
}

els.input.addEventListener('blur', () => {
  // Small delay so clicking Restart doesn't flash the overlay.
  setTimeout(() => {
    if (document.activeElement !== els.input && !els.test.hidden) els.wordsBox.classList.add('blurred');
  }, 50);
});
els.input.addEventListener('focus', () => els.wordsBox.classList.remove('blurred'));
els.wordsBox.addEventListener('click', focusInput);

// Any printable key typed while unfocused goes to the test.
document.addEventListener('keydown', (e) => {
  if (els.customDialog.open) return;
  if (document.activeElement === els.input || els.test.hidden) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    newTest();
    return;
  }
  const target = e.target;
  if (target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) return;
  if (e.key === 'Tab') return;
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) focusInput();
});

// From the results screen, Escape starts a new test.
document.addEventListener('keydown', (e) => {
  if (els.test.hidden && e.key === 'Escape' && !els.customDialog.open) {
    e.preventDefault();
    newTest();
  }
});

els.restart.addEventListener('click', newTest);

els.durations.forEach((btn) =>
  btn.addEventListener('click', () => {
    duration = Number(btn.dataset.duration);
    save('tm:duration', String(duration));
    newTest();
  }),
);

els.sources.forEach((btn) =>
  btn.addEventListener('click', () => {
    if (btn.dataset.source === 'custom') openCustomDialog();
    else setSource(btn.dataset.source);
  }),
);

window.addEventListener('resize', () => scrollToCurrent());

if (source === 'weak') {
  loadWeakKeys().then((keys) => {
    currentWeak = keys;
    newTest();
  });
} else {
  newTest();
}
