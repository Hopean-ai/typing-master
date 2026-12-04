// Targeted practice helpers, shared by the browser and the Worker.

/**
 * Keys you miss most, worst first. stats is {"a": [hits, misses], ...}.
 * Uses a smoothed miss rate so one slip on a rare key doesn't dominate, and
 * ignores keys you've typed fewer than `minSeen` times.
 */
export function weakKeys(stats, { limit = 6, minSeen = 8, minRate = 0.03 } = {}) {
  return Object.entries(stats)
    .filter(([key]) => /^[a-z]$/.test(key))
    .map(([key, [hits, misses]]) => ({ key, seen: hits + misses, rate: misses / (hits + misses + 4) }))
    .filter((k) => k.seen >= minSeen && k.rate >= minRate)
    .sort((a, b) => b.rate - a.rate)
    .slice(0, limit)
    .map((k) => ({ key: k.key, missRate: Math.round(k.rate * 1000) / 10 }));
}

/**
 * Words that drill your weak keys. About three in four words contain at least
 * one weak key (more weak keys = more likely); the rest are ordinary words so
 * the rhythm stays natural. Falls back to plain random words.
 */
export function weakKeyWords(list, keys, count, rand = Math.random) {
  const weak = new Set(keys);
  const scored = list
    .map((w) => ({ w, score: [...w].filter((c) => weak.has(c)).length }))
    .filter((x) => x.score > 0);
  const out = [];
  while (out.length < count) {
    let w;
    if (scored.length > 0 && rand() < 0.75) {
      const total = scored.reduce((s, x) => s + x.score, 0);
      let r = rand() * total;
      w = scored.find((x) => (r -= x.score) < 0)?.w ?? scored[scored.length - 1].w;
    } else {
      w = list[Math.floor(rand() * list.length)];
    }
    if (w !== out[out.length - 1] || list.length < 2) out.push(w);
  }
  return out;
}

/** Split pasted text into words to type, in order. */
export function textToWords(text, maxWords = 2000) {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.slice(0, 40))
    .slice(0, maxWords);
}

/** Add key stats b into a (returns a new object). */
export function mergeKeyStats(a, b) {
  const out = {};
  for (const src of [a, b]) {
    for (const [k, [hits, misses]] of Object.entries(src || {})) {
      const c = (out[k] ??= [0, 0]);
      c[0] += hits;
      c[1] += misses;
    }
  }
  return out;
}
