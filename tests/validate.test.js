import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateResult } from '../src/validate.js';

const good = {
  mode: 'time',
  durationSec: 30,
  wpm: 62.4,
  rawWpm: 65.0,
  accuracy: 96.2,
  correctKeystrokes: 160,
  incorrectKeystrokes: 6,
  correctWords: 30,
  incorrectWords: 1,
  completedAt: '2026-12-04T02:00:00Z',
};

test('accepts a normal result and drops unknown fields', () => {
  const r = validateResult(good);
  assert.equal(r.ok, true);
  assert.equal(r.value.wpm, 62.4);
  assert.equal('completedAt' in r.value, false);
});

test('rejects an unsupported duration', () => {
  assert.equal(validateResult({ ...good, durationSec: 45 }).ok, false);
});

test('rejects impossible numbers', () => {
  assert.equal(validateResult({ ...good, wpm: 900 }).ok, false);
  assert.equal(validateResult({ ...good, accuracy: 120 }).ok, false);
  assert.equal(validateResult({ ...good, wpm: Number.NaN }).ok, false);
  assert.equal(validateResult({ ...good, correctKeystrokes: 5000 }).ok, false);
  assert.equal(validateResult({ ...good, correctWords: 2.5 }).ok, false);
  assert.equal(validateResult({ ...good, wpm: 80, rawWpm: 60 }).ok, false);
});

test('rejects non-objects', () => {
  assert.equal(validateResult(null).ok, false);
  assert.equal(validateResult('hi').ok, false);
});
