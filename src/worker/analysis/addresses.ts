/** Comparing addresses written by different people: "2210 West Lake Road, Suite 4" and "2210 W. Lake Rd. #4". */
import { stateCode } from './places';
import { editSimilarity, foldText, wordOverlap } from './text';

const STREET_TYPES: Record<string, string> = {
  alley: 'aly', avenue: 'ave', av: 'ave', boulevard: 'blvd', boul: 'blvd', center: 'ctr', centre: 'ctr', circle: 'cir', court: 'ct', crossing: 'xing', drive: 'dr',
  expressway: 'expy', freeway: 'fwy', highway: 'hwy', lane: 'ln', parkway: 'pkwy', pky: 'pkwy', place: 'pl', plaza: 'plz', road: 'rd', route: 'rte', rt: 'rte',
  square: 'sq', str: 'st', street: 'st', terrace: 'ter', trail: 'trl', turnpike: 'tpke',
};
const STREET_TYPE_WORDS = new Set([...Object.values(STREET_TYPES), 'loop', 'pike', 'row', 'way']);

const DIRECTIONS: Record<string, string> = {
  north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw',
};
const DIRECTION_WORDS = new Set(Object.values(DIRECTIONS));

/** Abbreviations inside street and city names. They are written out, so "Lk Shore Dr" still equals "Lakeshore Drive". */
const NAME_WORDS: Record<string, string> = {
  blf: 'bluff', brg: 'bridge', crk: 'creek', fld: 'field', flds: 'fields', fls: 'falls', ft: 'fort', gdns: 'gardens', grv: 'grove', harbour: 'harbor', hbr: 'harbor',
  hl: 'hill', hls: 'hills', holw: 'hollow', hts: 'heights', ind: 'industrial', intl: 'international', jct: 'junction', lk: 'lake', lndg: 'landing', mdws: 'meadows',
  mem: 'memorial', mnr: 'manor', mt: 'mount', mtn: 'mountain', orch: 'orchard', pointe: 'point', pt: 'point', rdg: 'ridge', riv: 'river', smt: 'summit', spg: 'spring',
  spgs: 'springs', sta: 'station', vlg: 'village', vly: 'valley', vw: 'view',
  // "St" is a street far more often than a saint, so both become "st".
  saint: 'st',
  first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th',
};

const canonicalWord = (word: string): string => STREET_TYPES[word] ?? DIRECTIONS[word] ?? NAME_WORDS[word] ?? word;

const UNIT = /\b(?:suite|ste|unit|apartment|apt|room|rm|space|building|bldg)\s*#?\s*([a-z]?\d+[a-z]?|[a-z])\b|#\s*([a-z0-9]+)\b/;

export interface ParsedAddress {
  number: string | null;
  direction: string | null;
  street: string;
  type: string | null;
  unit: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  /** False for "Erie, PA 16505", which names a city and not a place that two submissions could share. */
  hasStreetNumber: boolean;
}

/** Folds punctuation and road names, and keeps commas because they separate street, city and state. */
function clean(address: string): string {
  return foldText(address)
    .replace(/['.]/g, '')
    .replace(/[;\n]+/g, ',')
    .replace(/[^a-z0-9,#-]+/g, ' ')
    .replace(/(?<!\d)-|-(?!\d)/g, ' ')
    .replace(/[,\s]+(?:usa|us|united states(?: of america)?)[,\s]*$/, '')
    .replace(/\bus (?:highway|hwy|route|rte|rt) (?=\d)/g, 'us ')
    .replace(/\b(?:state (?:highway|hwy|route|rte|rt|road|rd)|sr) (?=\d)/g, 'sr ')
    .replace(/\b(?:county (?:highway|hwy|route|rte|rt|road|rd)|cr) (?=\d)/g, 'cr ')
    .replace(/\s+/g, ' ')
    .trim();
}

const splitWords = (text: string): string[] => text.split(/[\s,]+/).filter(Boolean).map(canonicalWord);

/** Takes the ZIP code and state off the end of the text. A five-digit house number at the start is never a ZIP code. */
function takeStateAndZip(text: string): { rest: string; state: string | null; zip: string | null } {
  let rest = text;
  let zip: string | null = null;
  const zipMatch = /[\s,]+(\d{5})(?:-?\s?\d{4})?$/.exec(rest);
  if (zipMatch) {
    zip = zipMatch[1]!;
    rest = rest.slice(0, zipMatch.index);
  }
  for (const pattern of [/[\s,]+([a-z]{2})$/, /[\s,]+([a-z]+ [a-z]+(?: [a-z]+)?)$/, /[\s,]+([a-z]+)$/]) {
    const match = pattern.exec(rest);
    const code = match ? stateCode(match[1]) : null;
    if (match && code) return { rest: rest.slice(0, match.index), state: code.toLowerCase(), zip };
  }
  return { rest, state: null, zip };
}

/** Reads the parts of an address. Parse once when one address is compared with many. */
export function parseAddress(address: string): ParsedAddress {
  let text = clean(address);
  let unit: string | null = null;
  text = text.replace(UNIT, (_match, named: string | undefined, hash: string | undefined) => {
    unit = named ?? hash ?? null;
    return ' ';
  });
  const { rest, state, zip } = takeStateAndZip(text.replace(/\s+/g, ' ').replace(/\s*,[\s,]*/g, ',').replace(/^,|,$/g, '').trim());

  const segments = rest.split(',').filter((segment) => segment.trim() !== '');
  const streetAt = Math.max(0, segments.findIndex((segment) => /^\s*\d/.test(segment)));
  const words = splitWords(segments[streetAt] ?? '');
  const number = words[0] && /^\d+[a-z]?(?:-\d+)?$/.test(words[0]) ? words.shift()!.replace(/-\d+$/, '') : null;
  const cityWords = segments.length > streetAt + 1 ? splitWords(segments[segments.length - 1]!) : [];

  let typeAt = words.findIndex((word, index) => index > 0 && STREET_TYPE_WORDS.has(word));
  while (typeAt >= 0 && STREET_TYPE_WORDS.has(words[typeAt + 1] ?? '')) typeAt += 1;
  const beforeType = typeAt >= 0 ? words.slice(0, typeAt) : words;
  const afterType = typeAt >= 0 ? words.slice(typeAt + 1) : [];

  // "North Avenue" is a street name, "North Lake Road" is a direction and a name.
  const directions = beforeType.length > 1 && DIRECTION_WORDS.has(beforeType[0]!) ? [beforeType.shift()!] : [];
  if (DIRECTION_WORDS.has(afterType[0] ?? '') && (cityWords.length > 0 || afterType.length > 1)) directions.push(afterType.shift()!);
  // Without a comma, whatever follows the street type is the city: "2210 W Lake Rd Erie".
  if (cityWords.length === 0) cityWords.push(...afterType);

  return {
    number,
    direction: directions.length > 0 ? directions.join('') : null,
    street: beforeType.join(' '),
    type: typeAt >= 0 ? words[typeAt]! : null,
    unit,
    city: cityWords.length > 0 ? cityWords.join(' ') : null,
    state,
    zip,
    hasStreetNumber: beforeType.length > 0 && /\d/.test(rest),
  };
}

/** Splits "broadway new york" when the other address shows that "new york" is the city. */
function separateCity(address: ParsedAddress, city: string | null): ParsedAddress {
  if (address.city !== null || city === null || !address.street.endsWith(` ${city}`)) return address;
  return { ...address, street: address.street.slice(0, -city.length - 1), city };
}

/** Comparison form: "2210 West Lake Road, Suite 4, Erie, Pennsylvania 16505-3301" gives "2210 w lake rd ste 4 erie pa 16505". */
export function normalizeAddress(address: string): string {
  let unit: string | null = null;
  const withoutUnit = clean(address).replace(UNIT, (_match, named: string | undefined, hash: string | undefined) => {
    unit = named ?? hash ?? null;
    return ' ste ';
  });
  const { rest, state, zip } = takeStateAndZip(withoutUnit.trim());
  const words = splitWords(rest.replace(/-/g, ' '));
  return [...words, state, zip]
    .filter((word): word is string => word !== null)
    .map((word) => (word === 'ste' && unit !== null ? `ste ${unit}` : word))
    .join(' ');
}

/** Score multiplier for one part of the address, depending on whether both, one or neither address states it. */
function factor(a: string | null, b: string | null, whenDifferent: number, whenOneIsMissing: number): number {
  if (a === null && b === null) return 1;
  if (a === null || b === null) return whenOneIsMissing;
  return a === b ? 1 : whenDifferent;
}

function streetSimilarity(a: string, b: string): number {
  if (a === '' || b === '') return 0;
  return Math.max(wordOverlap(a.split(' '), b.split(' ')), editSimilarity(a.replace(/ /g, ''), b.replace(/ /g, '')));
}

/** Addresses at or above this score are the same place. */
export const SAME_ADDRESS = 0.8;

/**
 * From 0 to 1. Every part that disagrees lowers the score; a part that only one address states lowers it slightly.
 * A different house number, street, direction or state is always a different place.
 *
 * Scores that cannot reach `atLeast` are returned as 0 without comparing the street names, which is the slow part.
 */
export function compareAddresses(a: ParsedAddress, b: ParsedAddress, atLeast = 0): number {
  const sameArea = a.zip?.slice(0, 3) === b.zip?.slice(0, 3);
  const exactParts = factor(a.number, b.number, 0.3, 0.75)
    * factor(a.direction, b.direction, 0.6, 0.95)
    * factor(a.type, b.type, 0.75, 0.97)
    * factor(a.unit, b.unit, 0.9, 0.98)
    * factor(a.state, b.state, 0.2, 0.98)
    * factor(a.zip, b.zip, sameArea ? 0.9 : 0.6, 0.98);
  if (exactParts < atLeast) return 0;

  const [left, right] = [separateCity(a, b.city), separateCity(b, a.city)];
  const street = streetSimilarity(left.street, right.street);
  const sameZip = a.zip !== null && a.zip === b.zip;
  const cityDiffers = left.city !== null && right.city !== null && streetSimilarity(left.city, right.city) < SAME_ADDRESS;
  const city = cityDiffers ? (sameZip ? 0.9 : 0.5) : (left.city === null) === (right.city === null) ? 1 : 0.97;
  const score = exactParts * city * (street >= SAME_ADDRESS ? street : street * 0.5);
  return score < atLeast ? 0 : score;
}

export const addressSimilarity = (a: string, b: string): number => compareAddresses(parseAddress(a), parseAddress(b));
