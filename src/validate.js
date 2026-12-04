// Checks a test result sent by the browser before it is saved.
// The client can't be trusted, so this rejects impossible values.

const DURATIONS = [15, 30, 60];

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

  return { ok: true, value: { mode, durationSec, ...nums } };
}

function fail(error) {
  return { ok: false, error };
}
