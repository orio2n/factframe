// "Did you mean …?" for typos in ids, block types, properties and values.

/** Edit distance where swapping two neighbor letters counts as one edit ("hybird" → "hybrid"). */
export function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const normalize = (s) => String(s).toLowerCase().replace(/[\s_]+/g, '-');

/** The candidate closest to `word`, if it is close enough to be a typo; otherwise null. */
export function closest(word, candidates) {
  if (word == null || word === '') return null;
  const w = normalize(word);
  let best = null;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const c = normalize(candidate);
    if (c === w) return candidate;
    const d = distance(w, c);
    if (d < bestDistance) {
      bestDistance = d;
      best = candidate;
    }
  }
  return bestDistance <= Math.max(1, Math.floor(w.length / 3)) ? best : null;
}

/** 'Did you mean "x"? ' when a close candidate exists, else ''. Ready to prefix a hint. */
export function didYouMean(word, candidates) {
  const match = closest(word, candidates);
  return match != null ? `Did you mean "${match}"? ` : '';
}
