/** Comparing insured names the way a person would: "Lakefront Self-Storage LLC" is "Lakefront Self Storage, LLC". */
import { STATE_NAME_PATTERN } from './places';
import { editSimilarity, foldText, wordOverlap } from './text';

const LEGAL_SUFFIXES = new Set([
  'llc', 'lc', 'inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'ltd', 'limited', 'lp', 'llp', 'lllp', 'pllc', 'plc', 'pc', 'pa', 'na',
]);

const SPELLED_OUT_SUFFIXES: Array<[RegExp, string]> = [
  [/\bprofessional limited liability company\b/g, 'pllc'],
  [/\blimited liability company\b/g, 'llc'],
  [/\blimited liability partnership\b/g, 'llp'],
  [/\blimited partnership\b/g, 'lp'],
  [/\bprofessional corporation\b/g, 'pc'],
];

const ABBREVIATIONS: Record<string, string> = {
  assoc: 'associates', bros: 'brothers', centre: 'center', ctr: 'center', equip: 'equipment', grp: 'group', hldgs: 'holdings', inds: 'industries',
  intl: 'international', mfg: 'manufacturing', mgmt: 'management', natl: 'national', props: 'properties', svc: 'services', svcs: 'services', whse: 'warehouse',
};

/** Words that many unrelated businesses share. They say little about whether two names mean the same insured. */
const COMMON_WORDS = new Set([
  'and', 'of', 'the', 'at', 'for', 'a',
  'associates', 'brothers', 'center', 'enterprises', 'equipment', 'group', 'holdings', 'industries', 'international', 'investments', 'management', 'national',
  'american', 'partners', 'products', 'properties', 'property', 'realty', 'services', 'service', 'solutions', 'sons', 'supply', 'systems', 'united', 'usa', 'us',
  'automotive', 'auto', 'bakery', 'bar', 'brewery', 'brewing', 'cafe', 'clinic', 'cold', 'construction', 'dental', 'development', 'distillery', 'distribution',
  'distributors', 'fabrication', 'farms', 'food', 'foods', 'furniture', 'grill', 'health', 'hospitality', 'hotel', 'hotels', 'inn', 'kitchen', 'logistics',
  'machine', 'machining', 'manufacturing', 'market', 'medical', 'metal', 'metals', 'office', 'offices', 'plastic', 'plastics', 'press', 'print', 'printing', 'resort',
  'restaurant', 'restaurants', 'retail', 'self', 'shop', 'shops', 'steel', 'storage', 'store', 'stores', 'tool', 'warehouse', 'woodworking', 'works',
]);
const COMMON_WORD_WEIGHT = 0.35;

const weightOf = (word: string): number => (COMMON_WORDS.has(word) ? COMMON_WORD_WEIGHT : 1);

const ALIAS_MARKER = /\b(?:d\s?[./]?\s?b\s?[./]?\s?a|doing business as|trading as|also known as|formerly known as|a\/k\/a|aka|f\/k\/a|fka|t\/a)\b[.:]?/;

/** "LLC, an Ohio limited liability company" describes the entity that was just named. */
const ENTITY_DESCRIPTION = new RegExp(`(?<=.) an? (?:${STATE_NAME_PATTERN}) (?:llc|llp|lp|corporation|company|partnership)$`);
const OTHER_PARTIES = /(?<=.) (?:et al|etal|and (?:its |all )?(?:subsidiaries|affiliates|affiliated companies|related entities)(?: and affiliates)?)$/;

function normalizeSingleName(name: string): string {
  let text = name
    .replace(/[&+]/g, ' and ')
    .replace(/['.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  for (const [pattern, suffix] of SPELLED_OUT_SUFFIXES) text = text.replace(pattern, suffix);
  text = text.replace(OTHER_PARTIES, '').replace(ENTITY_DESCRIPTION, '');
  // "L. L. C." arrives as separate letters.
  text = text.replace(/(?<=\S)(?: [a-z]){2,4}$/, (letters) => {
    const joined = letters.replace(/ /g, '');
    return LEGAL_SUFFIXES.has(joined) ? ` ${joined}` : letters;
  });

  const words = text.split(' ').filter(Boolean);
  while (words.length > 1 && (LEGAL_SUFFIXES.has(words[words.length - 1]!) || words[words.length - 1] === 'and')) words.pop();
  if (words.length > 1 && words[0] === 'the') words.shift();
  return words.map((word) => ABBREVIATIONS[word] ?? word).join(' ');
}

/** The legal name first, then any trade or former names given with it. */
function nameVariants(name: string): string[] {
  return foldText(name).split(ALIAS_MARKER).map(normalizeSingleName).filter(Boolean);
}

/** Comparison form of the legal name: lower case, no punctuation, no legal suffix, no trade name. */
export function normalizeInsuredName(name: string): string {
  return nameVariants(name)[0] ?? '';
}

const joined = (name: string): string => name.replace(/ /g, '');

function similarityOf(a: string, b: string): number {
  if (joined(a) === joined(b)) return 1;
  return 0.65 * wordOverlap(a.split(' '), b.split(' '), weightOf) + 0.35 * editSimilarity(joined(a), joined(b));
}

/** Two businesses can trade under the same name, so a match between trade names alone is weaker evidence. */
const TRADE_NAME_WEIGHT = 0.75;

/** From 0 to 1. Identical after normalization gives 1. The order of the arguments does not matter. */
export function nameSimilarity(a: string, b: string): number {
  const left = nameVariants(a);
  const right = nameVariants(b);
  let best = 0;
  left.forEach((leftName, i) => right.forEach((rightName, j) => {
    const weight = i > 0 && j > 0 ? TRADE_NAME_WEIGHT : 1;
    best = Math.max(best, weight * similarityOf(leftName, rightName));
  }));
  return best;
}

/** What to look for in a system that only compares words: the two that tell this business best from others. */
export const searchWords = (name: string): string[] =>
  [...new Set(normalizeInsuredName(name).split(' ').filter((word) => word.length >= 2))].sort((a, b) => weightOf(b) - weightOf(a) || b.length - a.length).slice(0, 2);

/** True when nothing but spelling conventions, legal suffixes or a stated trade name separates the two names. */
export const isSameInsuredName = (a: string, b: string): boolean => nameSimilarity(a, b) === 1;
