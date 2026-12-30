/** Text folding, fuzzy comparison and wording shared by the whole module. */

/** Lower case, without accents, with typographic quotes and dashes made plain. */
export function foldText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .toLowerCase();
}

/** Folded words separated by single spaces. Everything except letters and digits becomes a space. */
export const foldWords = (text: string): string => foldText(text).replace(/[^a-z0-9]+/g, ' ').trim();

const NOT_AN_ANSWER = /^(?:n ?a|nan|null|not applicable|tbd|tba|tbc|unknown|pending|blank|same|see [a-z ]+|to follow|to be (?:advised|confirmed|determined|provided)|not (?:available|known|provided|stated|reported|sure))$/;

/** What a spreadsheet shows in a cell whose formula failed. */
const FORMULA_ERROR = /^#(?:n\/a|value!|ref!|div\/0!|name\?|num!|null!|spill!|calc!)$/i;

/** True for an empty cell and for text that stands in for an answer, such as "TBD", "N/A" or "-". */
export function isBlank(text: string | null | undefined): boolean {
  if (text === null || text === undefined || FORMULA_ERROR.test(text.trim())) return true;
  const words = foldWords(text);
  return words === '' || NOT_AN_ANSWER.test(words);
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const substitution = previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(Math.min(previous[j]! + 1, current[j - 1]! + 1, substitution));
    }
    previous = current;
  }
  return previous[b.length]!;
}

/** 1 for identical text, 0 for nothing in common. */
export function editSimilarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 0 : 1 - editDistance(a, b) / longest;
}

const SAME_WORD = 0.8;

/** Misspellings count as the same word. Numbers and short words must match exactly, because one character changes their meaning. */
function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 4 || b.length < 4 || /\d/.test(a) || /\d/.test(b)) return 0;
  const similarity = editSimilarity(a, b);
  return similarity >= SAME_WORD ? similarity : 0;
}

/**
 * Share of the combined word weight that two phrases have in common, from 0 to 1.
 * Each word is paired at most once, closest pairs first. The result does not depend on the order of the arguments.
 */
export function wordOverlap(a: readonly string[], b: readonly string[], weightOf: (word: string) => number = () => 1): number {
  const total = [...a, ...b].reduce((sum, word) => sum + weightOf(word), 0);
  if (total === 0) return 0;

  const pairs = a
    .flatMap((left, i) => b.map((right, j) => ({ i, j, left, right, similarity: wordSimilarity(left, right) })))
    .filter((pair) => pair.similarity > 0)
    .sort((p, q) => q.similarity - p.similarity || pairKey(p).localeCompare(pairKey(q)));

  const usedLeft = new Set<number>();
  const usedRight = new Set<number>();
  let shared = 0;
  for (const pair of pairs) {
    if (usedLeft.has(pair.i) || usedRight.has(pair.j)) continue;
    usedLeft.add(pair.i);
    usedRight.add(pair.j);
    shared += pair.similarity * (weightOf(pair.left) + weightOf(pair.right));
  }
  return shared / total;
}

const pairKey = (pair: { left: string; right: string }): string => [pair.left, pair.right].sort().join(' ');

/** "Dayton", "Dayton and Toledo", "Dayton, Toledo and Akron" */
export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`;
}

/** Small percentages keep two decimals, so 1.02% never reads as 1%. */
export const formatPercent = (percent: number): string => `${Number(percent.toFixed(percent < 10 ? 2 : 1))}%`;

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const EXCERPT_LENGTH = 160;

const singleSpaced = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Shortens document text at a word boundary. */
export function excerpt(text: string): string {
  const clean = singleSpaced(text);
  if (clean.length <= EXCERPT_LENGTH) return clean;
  const lastSpace = clean.lastIndexOf(' ', EXCERPT_LENGTH - 3);
  return `${clean.slice(0, lastSpace > 0 ? lastSpace : EXCERPT_LENGTH - 3)}...`;
}

/** Two versions of a text, shortened so that the first difference between them stays visible. */
export function excerptsOfChange(before: string, after: string): [string, string] {
  const [old, current] = [singleSpaced(before), singleSpaced(after)];
  let shared = 0;
  while (shared < old.length && old[shared] === current[shared]) shared += 1;
  const start = shared < EXCERPT_LENGTH / 2 ? 0 : old.lastIndexOf(' ', shared - 40) + 1;
  const fits = Math.max(old.length, current.length) <= EXCERPT_LENGTH;
  if (fits || start === 0) return [excerpt(old), excerpt(current)];
  return [`...${excerpt(old.slice(start))}`, `...${excerpt(current.slice(start))}`];
}

/** Document text in quotation marks at the end of a sentence, with one full stop however the text ends. */
export const closingQuote = (text: string): string => `"${excerpt(text).replace(/\.$/, '')}."`;
