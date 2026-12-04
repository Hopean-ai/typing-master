// Core typing test logic. No DOM access here, so it can be unit tested in Node
// and reused later when results are saved to an account.

export class TypingTest {
  /**
   * @param {string[]} words  Words the user is asked to type, in order.
   * @param {number} durationSec  Length of the test in seconds.
   */
  constructor(words, durationSec) {
    this.words = [...words];
    this.durationSec = durationSec;
    this.typed = [''];
    this.index = 0;
    this.correctKeystrokes = 0;
    this.incorrectKeystrokes = 0;
    // Per expected key: [hits, misses]. Drives targeted practice.
    this.keyStats = {};
    this.startTime = null;
    this.endTime = null;
  }

  get started() {
    return this.startTime !== null;
  }

  get finished() {
    return this.endTime !== null;
  }

  get currentWord() {
    return this.words[this.index] ?? '';
  }

  get currentTyped() {
    return this.typed[this.index];
  }

  /** Add more words to the end, for long tests. */
  addWords(more) {
    this.words.push(...more);
  }

  start(now) {
    if (!this.started) this.startTime = now;
  }

  finish(now) {
    if (this.started && !this.finished) this.endTime = now;
  }

  /** Type one printable character (not space). */
  type(char, now) {
    if (this.finished) return;
    this.start(now);
    const pos = this.currentTyped.length;
    const expected = this.currentWord[pos];
    if (expected === char) this.correctKeystrokes++;
    else this.incorrectKeystrokes++;
    if (expected !== undefined) {
      const key = expected.toLowerCase();
      const s = (this.keyStats[key] ??= [0, 0]);
      s[expected === char ? 0 : 1]++;
    }
    this.typed[this.index] += char;
  }

  /** Space moves to the next word. Ignored on an empty word. */
  space(now) {
    if (this.finished || this.currentTyped.length === 0) return;
    this.start(now);
    if (this.currentTyped === this.currentWord) this.correctKeystrokes++;
    else this.incorrectKeystrokes++;
    this.index++;
    this.typed[this.index] = '';
  }

  /**
   * Delete the last character. On an empty word, step back into the previous
   * word only if it has a mistake (correct words are locked in).
   */
  backspace() {
    if (this.finished) return;
    if (this.currentTyped.length > 0) {
      this.typed[this.index] = this.currentTyped.slice(0, -1);
      return;
    }
    if (this.index > 0 && !this.isWordCorrect(this.index - 1)) {
      this.typed.pop();
      this.index--;
    }
  }

  isWordCorrect(i) {
    return this.typed[i] === this.words[i];
  }

  /** Seconds elapsed, capped at the test duration. */
  elapsedSec(now) {
    if (!this.started) return 0;
    const end = this.finished ? this.endTime : now;
    return Math.min((end - this.startTime) / 1000, this.durationSec);
  }

  /**
   * Stats at a point in time.
   * - wpm: characters in correctly typed words (plus the space after each),
   *   divided by 5, per minute. Mistakes you leave behind don't count.
   * - rawWpm: every character typed, divided by 5, per minute.
   * - accuracy: correct keystrokes / all keystrokes (corrections still count
   *   against you).
   */
  stats(now) {
    const seconds = this.elapsedSec(now);
    let correctChars = 0;
    let typedChars = 0;
    let correctWords = 0;
    let incorrectWords = 0;

    for (let i = 0; i <= this.index; i++) {
      const typed = this.typed[i];
      const done = i < this.index;
      typedChars += typed.length + (done ? 1 : 0);
      if (done) {
        if (this.isWordCorrect(i)) {
          correctChars += typed.length + 1;
          correctWords++;
        } else {
          incorrectWords++;
        }
      } else if (typed.length > 0 && this.words[i].startsWith(typed)) {
        // The word in progress counts while it is correct so far.
        correctChars += typed.length;
      }
    }

    // chars / 5 per minute == chars * 12 / seconds
    const keystrokes = this.correctKeystrokes + this.incorrectKeystrokes;
    return {
      seconds,
      wpm: seconds > 0 ? (correctChars * 12) / seconds : 0,
      rawWpm: seconds > 0 ? (typedChars * 12) / seconds : 0,
      accuracy: keystrokes > 0 ? (this.correctKeystrokes / keystrokes) * 100 : 100,
      correctKeystrokes: this.correctKeystrokes,
      incorrectKeystrokes: this.incorrectKeystrokes,
      correctWords,
      incorrectWords,
    };
  }

  /** Final result, shaped for saving to an account in a later step. */
  result() {
    const s = this.stats(this.endTime);
    return {
      mode: 'time',
      durationSec: this.durationSec,
      wpm: round1(s.wpm),
      rawWpm: round1(s.rawWpm),
      accuracy: round1(s.accuracy),
      correctKeystrokes: s.correctKeystrokes,
      incorrectKeystrokes: s.incorrectKeystrokes,
      correctWords: s.correctWords,
      incorrectWords: s.incorrectWords,
      keyStats: structuredClone(this.keyStats),
      completedAt: new Date().toISOString(),
    };
  }
}

/** Pick `count` random words, never the same word twice in a row. */
export function randomWords(list, count, rand = Math.random) {
  const out = [];
  while (out.length < count) {
    const w = list[Math.floor(rand() * list.length)];
    if (w !== out[out.length - 1]) out.push(w);
  }
  return out;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}
