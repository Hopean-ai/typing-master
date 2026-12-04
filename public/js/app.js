import { TypingTest, randomWords } from './typing-test.js';
import { COMMON_WORDS } from './words.js';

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
  r: {
    wpm: document.getElementById('r-wpm'),
    acc: document.getElementById('r-acc'),
    raw: document.getElementById('r-raw'),
    keys: document.getElementById('r-keys'),
    words: document.getElementById('r-words'),
    time: document.getElementById('r-time'),
  },
};

let duration = loadDuration();
let test;
let tick = null;
let renderedCount = 0;

function loadDuration() {
  try {
    const saved = Number(localStorage.getItem('tm:duration'));
    if ([15, 30, 60].includes(saved)) return saved;
  } catch {
    /* storage unavailable */
  }
  return 30;
}

function saveDuration(value) {
  try {
    localStorage.setItem('tm:duration', String(value));
  } catch {
    /* storage unavailable */
  }
}

// ---------- Setup ----------

function newTest() {
  clearInterval(tick);
  tick = null;
  test = new TypingTest(randomWords(COMMON_WORDS, WORD_BATCH), duration);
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
      test.addWords(randomWords(COMMON_WORDS, WORD_BATCH));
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
  if (els.test.hidden && e.key === 'Escape') {
    e.preventDefault();
    newTest();
  }
});

els.restart.addEventListener('click', newTest);

els.durations.forEach((btn) =>
  btn.addEventListener('click', () => {
    duration = Number(btn.dataset.duration);
    saveDuration(duration);
    newTest();
  }),
);

window.addEventListener('resize', () => scrollToCurrent());

newTest();
