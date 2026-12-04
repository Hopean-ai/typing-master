import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weakKeys, weakKeyWords, textToWords, mergeKeyStats } from '../public/js/practice.js';
import { TypingTest } from '../public/js/typing-test.js';
import { validateResult } from '../src/validate.js';

test('weakKeys ranks by smoothed miss rate and skips rarely seen keys', () => {
  const stats = { a: [95, 5], q: [6, 6], z: [2, 3], e: [100, 0], ',': [1, 9] };
  const weak = weakKeys(stats);
  assert.deepEqual(weak.map((k) => k.key), ['q', 'a']); // z seen <8 times, e never missed, ',' not a letter
});

test('weakKeyWords mostly picks words containing weak keys', () => {
  const list = ['quiz', 'zoo', 'cat', 'dog', 'sun', 'map'];
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const words = weakKeyWords(list, ['z'], 400, rand);
  const withZ = words.filter((w) => w.includes('z')).length;
  assert.ok(withZ / words.length > 0.65, `only ${withZ} of ${words.length}`);
  assert.ok(words.some((w) => !w.includes('z')), 'should mix in ordinary words');
});

test('weakKeyWords falls back to random words without weak matches', () => {
  const words = weakKeyWords(['cat', 'dog'], ['x'], 10, Math.random);
  assert.equal(words.length, 10);
});

test('textToWords splits on whitespace and caps sizes', () => {
  assert.deepEqual(textToWords('  const x = 1;\n\treturn x;  '), ['const', 'x', '=', '1;', 'return', 'x;']);
  assert.equal(textToWords('a '.repeat(5000)).length, 2000);
  assert.equal(textToWords('x'.repeat(100))[0].length, 40);
});

test('mergeKeyStats adds hits and misses', () => {
  assert.deepEqual(mergeKeyStats({ a: [1, 2] }, { a: [3, 4], b: [1, 0] }), { a: [4, 6], b: [1, 0] });
  assert.deepEqual(mergeKeyStats(null, { a: [1, 0] }), { a: [1, 0] });
});

test('TypingTest records hits and misses per expected key', () => {
  const t = new TypingTest(['Hat'], 30);
  for (const c of 'hxt') t.type(c, 0);
  assert.deepEqual(t.keyStats, { h: [0, 1], a: [0, 1], t: [1, 0] });
  t.type('q', 0); // extra letter past the word isn't charged to any key
  assert.deepEqual(t.keyStats.t, [1, 0]);
});

test('validateResult accepts source and keyStats, rejects bad ones', () => {
  const base = {
    durationSec: 15, wpm: 40, rawWpm: 42, accuracy: 95,
    correctKeystrokes: 50, incorrectKeystrokes: 3, correctWords: 10, incorrectWords: 1,
  };
  const ok = validateResult({ ...base, source: 'weak', keyStats: { a: [10, 1] } });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.source, 'weak');
  assert.equal(validateResult(base).value.source, 'common');
  assert.equal(validateResult({ ...base, source: 'other' }).ok, false);
  assert.equal(validateResult({ ...base, keyStats: { ab: [1, 1] } }).ok, false);
  assert.equal(validateResult({ ...base, keyStats: { a: [1] } }).ok, false);
  assert.equal(validateResult({ ...base, keyStats: { a: [-1, 0] } }).ok, false);
  assert.equal(validateResult({ ...base, keyStats: [1, 2] }).ok, false);
});
