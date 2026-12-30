/** Words that carry no meaning in a search or a label. */
const STOP_WORDS = new Set(['a', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'by', 'does', 'for', 'from', 'has', 'have', 'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'their', 'there', 'this', 'to', 'was', 'were', 'what', 'when', 'which', 'with']);

/** Lower-case words and numbers. "$18,400,000" and "18400000" give the same word. */
export function wordsOf(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/(?<=\d),(?=\d{3})/g, '')
    .match(/[\p{L}\p{N}]+(?:['\u2019][\p{L}]+)?/gu);
  return (words ?? []).filter((word) => !STOP_WORDS.has(word));
}

/** Brings common word forms together: sprinklers and sprinklered, refrigeration and refrigerated. */
export function stem(word: string): string {
  if (word.length < 5 || /\d/.test(word)) return word;
  const root = word.replace(/(?:ations?|ated|ating|ions?|ings?|ed|es|(?<!s)s|ly)$/, '');
  return root.length >= 4 ? root.replace(/e$/, '') : word;
}
