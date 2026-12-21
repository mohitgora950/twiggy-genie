/** Lower-case words and numbers, in any script. */
export function words(text: string): string[] {
  return (
    text
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  );
}

/** Number of single-letter changes between two strings. */
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(Math.min(change, (previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1));
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/** 1 means the same, 0 means nothing in common. */
export function similarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 1 : 1 - editDistance(a, b) / longest;
}

/** Accepts plurals, word beginnings ("dessert") and one typo in longer words ("biriyani"). */
export function wordMatches(searched: string, word: string): boolean {
  const stem = searched.length > 3 ? searched.replace(/s$/, '') : searched;
  if (word === stem || (stem.length >= 4 && word.startsWith(stem))) return true;
  return stem.length >= 5 && editDistance(stem, word) <= 1;
}

export function matchesAllWords(searched: string[], text: string): boolean {
  const available = words(text);
  return searched.every((word) => available.some((candidate) => wordMatches(word, candidate)));
}
