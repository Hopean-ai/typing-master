import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TypingTest, randomWords } from '../public/js/typing-test.js';

function typeString(t, str, now = 0) {
  for (const ch of str) {
    if (ch === ' ') t.space(now);
    else t.type(ch, now);
  }
}

test('starts on the first keystroke', () => {
  const t = new TypingTest(['hello', 'world'], 30);
  assert.equal(t.started, false);
  t.type('h', 1000);
  assert.equal(t.started, true);
  assert.equal(t.startTime, 1000);
});

test('counts correct and incorrect keystrokes', () => {
  const t = new TypingTest(['cat', 'dog'], 30);
  typeString(t, 'cxt dog');
  // c, t, space (word wrong), d, o, g = 5 correct... space after wrong word is incorrect
  assert.equal(t.correctKeystrokes, 5);
  assert.equal(t.incorrectKeystrokes, 2);
});

test('space on an empty word is ignored', () => {
  const t = new TypingTest(['a', 'b'], 30);
  t.space(0);
  assert.equal(t.index, 0);
  assert.equal(t.started, false);
});

test('backspace returns into a wrong previous word but not a correct one', () => {
  const t = new TypingTest(['one', 'two', 'six'], 30);
  typeString(t, 'one twx ');
  assert.equal(t.index, 2);
  t.backspace();
  assert.equal(t.index, 1);
  assert.equal(t.currentTyped, 'twx');
  t.backspace();
  t.backspace();
  t.backspace();
  assert.equal(t.currentTyped, '');
  t.backspace(); // "one" is correct, so stay put
  assert.equal(t.index, 1);
});

test('wpm counts only correct words plus their spaces', () => {
  const t = new TypingTest(['hello', 'world', 'again'], 60);
  t.start(0);
  typeString(t, 'hello wrold ', 0);
  // At 12 seconds: "hello " = 6 correct chars. 6/5 per 0.2 min = 6 wpm.
  const s = t.stats(12_000);
  assert.equal(s.wpm, 6);
  // Raw counts all 12 typed chars: 12/5/0.2 = 12.
  assert.equal(s.rawWpm, 12);
  assert.equal(s.correctWords, 1);
  assert.equal(s.incorrectWords, 1);
});

test('word in progress counts while it is correct so far', () => {
  const t = new TypingTest(['hello', 'world'], 60);
  t.start(0);
  typeString(t, 'hello wor', 0);
  // 6 + 3 = 9 correct chars at 0.1 min: 9/5/0.1 = 18
  assert.equal(t.stats(6_000).wpm, 18);
});

test('accuracy keeps corrected mistakes', () => {
  const t = new TypingTest(['ab'], 30);
  t.type('x', 0);
  t.backspace();
  t.type('a', 0);
  t.type('b', 0);
  assert.equal(Math.round(t.stats(1000).accuracy), 67);
});

test('elapsed time is capped at the duration and finish freezes input', () => {
  const t = new TypingTest(['a', 'b'], 15);
  t.type('a', 0);
  assert.equal(t.elapsedSec(20_000), 15);
  t.finish(15_000);
  t.type('x', 16_000);
  assert.equal(t.currentTyped, 'a');
  const r = t.result();
  assert.equal(r.durationSec, 15);
  assert.equal(r.mode, 'time');
});

test('randomWords never repeats a word back to back', () => {
  let i = 0;
  const seq = [0, 0, 0.6, 0.6, 0.1];
  const words = randomWords(['a', 'b'], 3, () => seq[i++ % seq.length]);
  assert.deepEqual(words, ['a', 'b', 'a']);
});
