// Checks a test result sent by the browser before it is saved.
// The client can't be trusted, so this rejects impossible values.

const DURATIONS = [15, 30, 60];
const SOURCES = ['common', 'weak', 'custom'];

export function validateResult(body) {
  if (!body || typeof body !== 'object') return fail('body must be an object');

  const mode = body.mode ?? 'time';
  if (mode !== 'time') return fail('mode must be "time"');

  const durationSec = body.durationSec;
  if (!DURATIONS.includes(durationSec)) return fail(`durationSec must be one of ${DURATIONS.join(', ')}`);

  const nums = {};
  for (const [key, max] of [
    ['wpm', 350],
    ['rawWpm', 350],
    ['accuracy', 100],
  ]) {
    const v = body[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) {
      return fail(`${key} must be a number from 0 to ${max}`);
    }
    nums[key] = Math.round(v * 10) / 10;
  }

  // At most ~30 keystrokes a second is far beyond any human.
  const maxKeys = durationSec * 30;
  for (const key of ['correctKeystrokes', 'incorrectKeystrokes', 'correctWords', 'incorrectWords']) {
    const v = body[key];
    if (!Number.isInteger(v) || v < 0 || v > maxKeys) return fail(`${key} must be a whole number from 0 to ${maxKeys}`);
    nums[key] = v;
  }

  if (nums.wpm > nums.rawWpm + 0.1) return fail('wpm cannot exceed rawWpm');

  const source = body.source ?? 'common';
  if (!SOURCES.includes(source)) return fail(`source must be one of ${SOURCES.join(', ')}`);

  let keyStats = null;
  if (body.keyStats != null) {
    const checked = validateKeyStats(body.keyStats, maxKeys);
    if (!checked.ok) return checked;
    keyStats = checked.value;
  }

  return { ok: true, value: { mode, source, durationSec, ...nums, keyStats } };
}

/** {"a": [hits, misses], ...} with single-character keys. */
function validateKeyStats(stats, maxKeys) {
  if (typeof stats !== 'object' || Array.isArray(stats)) return fail('keyStats must be an object');
  const entries = Object.entries(stats);
  if (entries.length > 120) return fail('keyStats has too many keys');
  const out = {};
  for (const [key, pair] of entries) {
    if ([...key].length !== 1) return fail('keyStats keys must be single characters');
    if (
      !Array.isArray(pair) || pair.length !== 2 ||
      !pair.every((n) => Number.isInteger(n) && n >= 0 && n <= maxKeys)
    ) {
      return fail('keyStats values must be [hits, misses]');
    }
    out[key] = [pair[0], pair[1]];
  }
  return { ok: true, value: out };
}

function fail(error) {
  return { ok: false, error };
}
