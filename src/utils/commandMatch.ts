const SCORE_BASE = 1;
const SCORE_CONTIGUOUS = 8;
const SCORE_WORD_START = 12;
const SCORE_STRING_START = 16;

function isBoundary(text: string, i: number): boolean {
  if (i === 0) return true;
  const prev = text[i - 1];
  return prev === ' ' || prev === '.' || prev === '-' || prev === '_';
}

/**
 * Scores `query` as a subsequence of `text`. Returns 0 when it is not a
 * subsequence at all. Higher is better; scores are only comparable for the
 * same query.
 */
export function matchScore(text: string, query: string): number {
  if (query === '') return SCORE_BASE;

  const hay = text.toLowerCase();
  const needle = query.toLowerCase();

  let score = 0;
  let from = 0;
  let lastHit = -2;

  for (const ch of needle) {
    const hit = hay.indexOf(ch, from);
    if (hit === -1) return 0;

    let points = SCORE_BASE;
    if (hit === 0) points = SCORE_STRING_START;
    else if (isBoundary(hay, hit)) points = SCORE_WORD_START;
    else if (hit === lastHit + 1) points = SCORE_CONTIGUOUS;

    score += points;
    lastHit = hit;
    from = hit + 1;
  }

  return score;
}

/**
 * Filters out non-matches and sorts the rest best-first. Ties keep their
 * original relative order.
 */
export function rankBy<T>(items: T[], query: string, key: (item: T) => string): T[] {
  return items
    .map((item, index) => ({ item, index, score: matchScore(key(item), query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => (b.score - a.score) || (a.index - b.index))
    .map((entry) => entry.item);
}
